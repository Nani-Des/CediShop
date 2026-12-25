"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { notifyNewOrder, notifyRefund, notifyStatusChange } from "@/db/notify";
import { changeOrderStatus, getOrder, OrderActionError } from "@/db/orders";
import { confirmPayment } from "@/db/payments";
import { refundOrder, RefundError } from "@/db/refunds";
import { tenantTag } from "@/db/queries/storefront";
import { requireOwner, requireShop } from "@/lib/auth/dal";
import { formatMoney, parseCedis } from "@/lib/money";
import { PaystackError } from "@/lib/paystack";
import { smsConfigured } from "@/lib/sms";
import { formValues, type FormState } from "@/lib/validation";

const statusChange = z.object({
  orderId: z.uuid(),
  to: z.enum(["processing", "ready", "completed", "cancelled"]),
  reason: z
    .string()
    .trim()
    .max(200, "Keep the reason under 200 characters")
    .optional()
    .transform((v) => v || null),
});

/** Order page → Accept / Ready / Completed / Cancel. Owners and staff can both do this. */
export async function updateOrderStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, shop } = await requireShop();
  const parsed = statusChange.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Something went wrong. Please refresh and try again." };
  const { orderId, to, reason } = parsed.data;

  let result: Awaited<ReturnType<typeof changeOrderStatus>>;
  try {
    result = await changeOrderStatus(shop.id, orderId, to, { actorId: user.id, reason });
  } catch (err) {
    if (err instanceof OrderActionError) return { error: err.message };
    throw err;
  }

  // Cancelling puts stock back: refresh the storefront ("Sold out" → available).
  if (to === "cancelled") updateTag(tenantTag(shop.id));
  // Re-render the order page with its new status and next steps.
  refresh();
  // Text the customer after the response, so the button feels instant.
  after(() => notifyStatusChange(orderId, result.status, reason));

  const booking = result.method === "booking";
  const messages: Record<string, string> = {
    processing: booking ? "Booking confirmed." : "Accepted.",
    ready: "Marked as ready.",
    completed: booking ? "Booking done. 🎉" : "Order completed. 🎉",
    cancelled: booking ? "Booking cancelled. That time is free again." : "Order cancelled and stock put back.",
    refunded: booking ? "Booking cancelled and refund started. That time is free again." : "Order cancelled, refund started and stock put back.",
  };
  // Only promise a text when one can actually go out (the History shows the outcome).
  const text = !smsConfigured() || result.status === "completed" ? "" : " We're texting the customer.";
  return { ok: true, message: messages[result.status] + text };
}

/** Order page → Refunds → "Refund money". Owners only: it sends money away. */
export async function refundMoney(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, shop } = await requireOwner();
  const values = formValues(formData, ["orderId"]);
  const orderId = z.uuid().safeParse(formData.get("orderId"));
  if (!orderId.success) return { error: "Something went wrong. Please refresh and try again." };
  const amountMinor = parseCedis(String(formData.get("amount") ?? ""));
  const note = String(formData.get("note") ?? "").trim().replace(/\s+/g, " ");
  const fieldErrors: Record<string, string[]> = {};
  if (!amountMinor) fieldErrors.amount = ["Enter an amount, e.g. 10 or 12.50"];
  if (note.length < 3) fieldErrors.note = ["Tell the customer why. We text it to them."];
  else if (note.length > 160) fieldErrors.note = ["Keep it under 160 characters"];
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };

  let result: Awaited<ReturnType<typeof refundOrder>>;
  try {
    result = await refundOrder(shop.id, orderId.data, { amountMinor: amountMinor!, note, actorId: user.id });
  } catch (err) {
    if (err instanceof RefundError) return { error: err.message, values };
    throw err;
  }
  refresh();
  after(() => notifyRefund(orderId.data, result.amountMinor, note));
  return { ok: true, message: `Refund of ${formatMoney(result.amountMinor)} started. Paystack usually needs a few working days.` };
}

/** Waiting for payment → "Check payment with Paystack", e.g. when the customer says they've paid. */
export async function checkOrderPayment(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireShop();
  const id = z.uuid().safeParse(formData.get("orderId"));
  const order = id.success ? await getOrder(shop.id, id.data) : null;
  if (!order?.paymentRef || order.paymentStatus === "paid") return { error: "There's no payment to check for this order." };
  try {
    const result = await confirmPayment(order.paymentRef);
    if (result.status !== "paid") {
      return { error: result.status === "pending" ? "Paystack says the payment isn't finished yet." : "Paystack has no successful payment for this order yet." };
    }
    if (result.newlyPaid) after(() => notifyNewOrder(result.orderId));
    updateTag(tenantTag(shop.id));
  } catch (err) {
    if (err instanceof PaystackError) return { error: err.message };
    throw err;
  }
  refresh();
  return { ok: true, message: "Paid online ✓" };
}

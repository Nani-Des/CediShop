"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { notifyStatusChange } from "@/db/notify";
import { changeOrderStatus, OrderActionError } from "@/db/orders";
import { tenantTag } from "@/db/queries/storefront";
import { requireShop } from "@/lib/auth/dal";
import { smsConfigured } from "@/lib/sms";
import type { FormState } from "@/lib/validation";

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

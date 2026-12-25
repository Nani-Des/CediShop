import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { notifyNewOrder, notifyPaidOnline } from "@/db/notify";
import { confirmPayment } from "@/db/payments";
import { confirmPlanPayment } from "@/db/plans";
import { tenantTag } from "@/db/queries/storefront";
import { settleRefund } from "@/db/refunds";
import { reportError } from "@/lib/monitoring/report";
import { readRefundEvent } from "@/lib/payments";
import { verifyWebhookSignature } from "@/lib/paystack";
import { isPlanReference } from "@/lib/plans";

/**
 * Paystack → CediShop payment notifications. Set this URL in the Paystack
 * dashboard (Settings → API Keys & Webhooks): https://app.<root domain>/api/paystack/webhook
 * (the proxy skips /api, so it works on any of our hostnames).
 *
 * Only signed requests are accepted, and the event body is never trusted on its
 * own: confirmPayment re-verifies the transaction with Paystack's API.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("x-paystack-signature"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let event: { event?: string; data?: { reference?: unknown } & Record<string, unknown> };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  if (event.event === "charge.success" && typeof event.data?.reference === "string" && isPlanReference(event.data.reference)) {
    const result = await confirmPlanPayment(event.data.reference);
    if (result.status === "paid" && result.newlyPaid) revalidateTag(tenantTag(result.tenantId), { expire: 0 });
  } else if (event.event === "charge.success" && typeof event.data?.reference === "string") {
    // Throws if Paystack can't be reached → 500, and Paystack retries later.
    const result = await confirmPayment(event.data.reference);
    // A late payment brought a cancelled order back and took its stock again.
    if (result.status === "paid" && result.reinstated) revalidateTag(tenantTag(result.tenantId), "max");
    // Only the call that marked it paid sends the alerts (the return page may race us).
    if (result.status === "paid" && result.newlyPaid) after(() => notifyNewOrder(result.orderId));
    if (result.status === "paid" && result.switched) after(() => notifyPaidOnline(result.orderId));
  } else if (event.event?.startsWith("refund.")) {
    const refund = readRefundEvent(event.event, event.data);
    if (refund && !(await settleRefund(refund))) {
      // Not one of ours, or Paystack changed a field name: say which fields came, never their values.
      await reportError("paystack/refund-webhook", new Error(`${event.event} matched no refund; fields: ${Object.keys(event.data ?? {}).join(", ")}`));
    }
  }
  // Acknowledge everything else so Paystack doesn't keep retrying.
  return new Response("ok");
}

/**
 * Online payments (Paystack) — the rules, kept free of I/O so they're easy to test.
 *
 * Money flow for an online order:
 *   customer pays the order total → Paystack splits it:
 *     • CediShop keeps its commission (a % of the items, never of the delivery fee)
 *     • the shop's subaccount gets the rest, minus Paystack's own fee (the shop bears it)
 */

import { BRAND_DOMAIN } from "@/lib/platform";

export type Plan = "free" | "pro";

/** CediShop's commission per plan, in basis points (500 = 5%). */
export const COMMISSION_BPS: Record<Plan, number> = { free: 500, pro: 200 };

/** Paystack's local-channel fee in Ghana, for showing merchants an estimate only. */
export const PAYSTACK_FEE_ESTIMATE_BPS = 195;

export function commissionPercent(plan: Plan) {
  return COMMISSION_BPS[plan] / 100;
}

/** CediShop's cut of an order, in pesewas. Charged on items only — delivery fees go to the shop in full. */
export function platformFee(subtotalMinor: number, plan: Plan) {
  return Math.round((subtotalMinor * COMMISSION_BPS[plan]) / 10_000);
}

/** Roughly what the shop receives for an online order (Paystack's fee is an estimate). */
export function estimatedPayout(totalMinor: number, platformFeeMinor: number) {
  return totalMinor - platformFeeMinor - Math.round((totalMinor * PAYSTACK_FEE_ESTIMATE_BPS) / 10_000);
}

// ─── What a shop accepts ────────────────────────────────────────────────────

/** Stored on tenants.payments. Edited in Settings → Payments. */
export type PaymentOptions = { online: boolean; onFulfillment: boolean };
export const DEFAULT_PAYMENT_OPTIONS: PaymentOptions = { online: false, onFulfillment: true };

export type PaymentChoice = "online" | "on_fulfillment";

/**
 * The payment choices checkout offers. Online needs a payout account (and
 * Paystack keys on the server); if nothing else is left, customers can always
 * pay on pickup/delivery so checkout is never a dead end.
 */
export function availablePayments(options: PaymentOptions | null | undefined, onlineReady: boolean): PaymentChoice[] {
  const choices: PaymentChoice[] = [];
  if (options?.online && onlineReady) choices.push("online");
  if (options?.onFulfillment !== false || choices.length === 0) choices.push("on_fulfillment");
  return choices;
}

/** Where a shop's money goes. Shown in Settings; the full account number stays with Paystack. */
export type PayoutAccount = {
  type: PayoutType;
  bankCode: string;
  bankName: string;
  accountLast4: string;
  accountName?: string | null;
};
export type PayoutType = "mobile_money" | "bank";

// ─── Orders ─────────────────────────────────────────────────────────────────

export const PAYSTACK = "paystack";
export { PAY_ON_FULFILLMENT } from "./fulfillment";

/** Unpaid online orders hold their stock this long, then are cancelled. */
export const PAYMENT_WINDOW_MINUTES = 30;

export function paymentExpired(createdAt: Date, now = new Date()) {
  return now.getTime() - createdAt.getTime() > PAYMENT_WINDOW_MINUTES * 60_000;
}

/*
 * Paystack references must be unique per attempt and may only contain
 * letters, digits, "-", "." and "=". Ours carry the order id, so a webhook or
 * callback always leads back to its order: cs-<order id without dashes>-<random>.
 */
const REFERENCE = /^cs-([0-9a-f]{32})-[0-9a-f]{8}$/;

export function paymentReference(orderId: string, random: string) {
  return `cs-${orderId.replace(/-/g, "").toLowerCase()}-${random}`;
}

export function orderIdFromReference(reference: string): string | null {
  const m = REFERENCE.exec(reference);
  if (!m) return null;
  const h = m[1];
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Paystack requires an email. Customers may not give one, so use a stand-in tied to their phone. */
export function paymentEmail(email: string | null | undefined, phone: string) {
  return email || `${phone.replace(/\D/g, "")}@customers.${BRAND_DOMAIN}`;
}

// ─── Refunds ────────────────────────────────────────────────────────────────

/** What's wrong with refunding `amountMinor` of this order now, or null. */
export function checkRefundAmount(
  order: { paymentStatus: string; status: string; totalMinor: number; refundedMinor: number },
  amountMinor: number,
): string | null {
  if (order.paymentStatus !== "paid") return "Only orders paid online can be refunded here.";
  if (order.status === "cancelled") return "This order is cancelled.";
  const left = order.totalMinor - order.refundedMinor;
  if (left <= 0) return "This order has been refunded in full.";
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) return "Enter an amount to refund.";
  if (amountMinor > left) return `You can refund up to ${(left / 100).toFixed(2)}.`;
  const open = ["pending", "processing", "ready"].includes(order.status);
  if (open && amountMinor === left) return "To refund all of it, cancel the order: that also puts the items back in stock.";
  return null;
}

export type RefundEvent = { status: "processed" | "failed"; transactionRef: string | null; refundId: string | null; reason: string | null };

const text = (v: unknown) => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : null);

/**
 * Reads a Paystack refund webhook. Accepts the field names Paystack is known to
 * use, so a renamed field shows up as null (and gets reported) rather than as a
 * wrong match. Returns null for events that change nothing (pending, processing).
 */
export function readRefundEvent(event: string, data: unknown): RefundEvent | null {
  const status = event === "refund.processed" ? "processed" : event === "refund.failed" ? "failed" : null;
  if (!status || !data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const transaction = d.transaction && typeof d.transaction === "object" ? (d.transaction as Record<string, unknown>) : null;
  return {
    status,
    transactionRef: text(d.transaction_reference) ?? text(transaction?.reference) ?? text(d.reference),
    refundId: text(d.id) ?? text(d.refund_reference),
    reason: text(d.reason) ?? text(d.message) ?? text(d.status_message),
  };
}

/** "Pay online instead": a pay-on-pickup/delivery order that's still open, at a shop taking online payments. */
export function canPayOnlineInstead(
  order: { paymentStatus: string; status: string; totalMinor: number },
  shop: { payments: { online: boolean } | null; subaccount?: string | null; hasPayout?: boolean },
) {
  return (
    order.paymentStatus === "on_fulfillment" &&
    ["pending", "processing", "ready"].includes(order.status) &&
    order.totalMinor > 0 &&
    Boolean(shop.payments?.online) &&
    Boolean(shop.subaccount ?? shop.hasPayout)
  );
}

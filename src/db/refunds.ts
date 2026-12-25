import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, orders, refunds } from "@/db/schema";
import { formatMoney } from "@/lib/money";
import { reportError } from "@/lib/monitoring/report";
import { checkRefundAmount, type RefundEvent } from "@/lib/payments";
import { createRefund, PaystackError } from "@/lib/paystack";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A refund the merchant can't make (shown to them). */
export class RefundError extends Error {}

/**
 * Asks Paystack to refund part of an order's payment and records it. Call
 * inside a transaction that holds the order's row lock, so two clicks can't
 * refund twice. Paystack finishes refunds later; its webhook says how it went
 * (settleRefund). If Paystack says no, nothing is recorded.
 */
export async function requestRefund(
  tx: Tx,
  order: { id: string; tenantId: string; paymentRef: string | null },
  amountMinor: number,
  note: string | null,
  actorId: string | null,
) {
  if (!order.paymentRef) throw new RefundError("This payment can't be refunded automatically. Please contact support.");
  let paystack: Awaited<ReturnType<typeof createRefund>>;
  try {
    paystack = await createRefund(order.paymentRef, { amountMinor, note });
  } catch (err) {
    if (err instanceof PaystackError) throw new RefundError(`Paystack couldn't make this refund: ${err.message}`);
    throw err;
  }
  await tx.insert(refunds).values({
    tenantId: order.tenantId,
    orderId: order.id,
    transactionRef: order.paymentRef,
    paystackRefundId: paystack.id === undefined || paystack.id === null ? null : String(paystack.id),
    amountMinor,
    note,
    actorId,
  });
  await tx
    .update(orders)
    .set({ refundedMinor: sql`${orders.refundedMinor} + ${amountMinor}` })
    .where(eq(orders.id, order.id));
}

/**
 * "Refund money" on a paid order: part of it, or the rest of a completed order.
 * Refunding everything from an order that's still open is cancelling, which
 * also puts its items back: changeOrderStatus does that.
 */
export async function refundOrder(tenantId: string, orderId: string, input: { amountMinor: number; note: string; actorId: string }) {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
      .for("update");
    if (!order) throw new RefundError("We couldn't find that order.");
    const problem = checkRefundAmount(order, input.amountMinor);
    if (problem) throw new RefundError(problem);

    await requestRefund(tx, order, input.amountMinor, input.note, input.actorId);
    const all = order.refundedMinor + input.amountMinor === order.totalMinor;
    if (all) await tx.update(orders).set({ status: "refunded" }).where(eq(orders.id, orderId));
    await tx.insert(orderEvents).values({
      tenantId,
      orderId,
      type: "refund",
      ...(all ? { status: "refunded" as const } : {}),
      note: `${formatMoney(input.amountMinor)}: ${input.note}`,
      actorId: input.actorId,
    });
    return { all, amountMinor: input.amountMinor };
  });
}

/** Paystack's webhook: a refund went through or failed. Safe to receive more than once. */
export async function settleRefund(event: RefundEvent) {
  const pending = eq(refunds.status, "pending");
  const [refund] = await db
    .select()
    .from(refunds)
    .where(
      event.refundId
        ? and(pending, sql`(${refunds.paystackRefundId} = ${event.refundId} or (${refunds.paystackRefundId} is null and ${refunds.transactionRef} = ${event.transactionRef ?? ""}))`)
        : and(pending, eq(refunds.transactionRef, event.transactionRef ?? "")),
    )
    .orderBy(asc(refunds.createdAt))
    .limit(1);
  if (!refund) return null;

  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(refunds)
      .set({ status: event.status, failureReason: event.status === "failed" ? (event.reason ?? "Paystack didn't say why") : null, updatedAt: new Date() })
      .where(and(eq(refunds.id, refund.id), eq(refunds.status, "pending")))
      .returning();
    if (!claimed || !refund.orderId) return;
    if (event.status === "failed" && refund.kind === "merchant") {
      // The money is still with the shop: it can be refunded again.
      await tx
        .update(orders)
        .set({ refundedMinor: sql`greatest(${orders.refundedMinor} - ${refund.amountMinor}, 0)` })
        .where(eq(orders.id, refund.orderId));
    }
    await tx.insert(orderEvents).values({
      tenantId: refund.tenantId,
      orderId: refund.orderId,
      type: event.status === "failed" ? "refund_failed" : "refund_done",
      note: `${formatMoney(refund.amountMinor)}${event.status === "failed" ? `: ${claimed.failureReason}` : ""}`,
    });
  });
  if (event.status === "failed") await reportError("refunds/failed", new Error(`Paystack refund ${refund.id} failed: ${event.reason ?? "no reason"}`));
  return refund;
}

/**
 * The customer paid twice for one order (two tabs, or a payment that went
 * through late). The order counts once; the extra payment goes back. Only
 * the first call for a payment refunds it.
 */
export async function refundDuplicate(
  order: { id: string; tenantId: string },
  reference: string,
  amountMinor: number,
  why: "twice" | "cancelled" = "twice",
) {
  const [row] = await db
    .insert(refunds)
    .values({ tenantId: order.tenantId, orderId: order.id, transactionRef: reference, amountMinor, kind: "duplicate", note: why === "twice" ? "Paid twice" : "Paid after the order was cancelled" })
    .onConflictDoNothing()
    .returning();
  if (!row) return;
  let failure: string | null = null;
  try {
    const paystack = await createRefund(reference, { note: why === "twice" ? "Paid twice for the same order" : "The order was cancelled before this payment arrived" });
    if (paystack.id !== undefined && paystack.id !== null) await db.update(refunds).set({ paystackRefundId: String(paystack.id) }).where(eq(refunds.id, row.id));
  } catch (err) {
    failure = err instanceof Error ? err.message : String(err);
    await db.update(refunds).set({ status: "failed", failureReason: failure.slice(0, 300) }).where(eq(refunds.id, row.id));
    await reportError("refunds/duplicate", err);
  }
  const what = why === "twice" ? `The customer paid ${formatMoney(amountMinor)} a second time (${reference}).` : `The customer paid ${formatMoney(amountMinor)} online after the order was cancelled (${reference}).`;
  await db.insert(orderEvents).values({
    tenantId: order.tenantId,
    orderId: order.id,
    type: "paid_twice",
    note: failure
      ? `${what} Refunding it failed: ${failure}. Refund it in Paystack or pay them back yourself.`
      : `${what} That payment is being refunded.`,
  });
}

/** For the order page and the receipt. */
export function listRefunds(tenantId: string, orderId: string) {
  return db
    .select({ id: refunds.id, amountMinor: refunds.amountMinor, note: refunds.note, status: refunds.status, kind: refunds.kind, failureReason: refunds.failureReason, createdAt: refunds.createdAt })
    .from(refunds)
    .where(and(eq(refunds.tenantId, tenantId), eq(refunds.orderId, orderId)))
    .orderBy(asc(refunds.createdAt));
}

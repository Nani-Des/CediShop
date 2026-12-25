import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { getBusyTimes } from "@/db/booking-times";
import { bookings, orderEvents, orderItems, orders, products, tenants } from "@/db/schema";
import { refundDuplicate } from "@/db/refunds";
import { reportError } from "@/lib/monitoring/report";
import { hasRoom } from "@/lib/booking";
import { currentPlanSql } from "@/db/plan-sql";
import { canPayOnlineInstead, orderIdFromReference, PAYMENT_WINDOW_MINUTES, paymentEmail, paymentExpired, paymentReference, platformFee } from "@/lib/payments";
import { initializeTransaction, PaystackError, verifyTransaction } from "@/lib/paystack";
import { shopBaseUrl } from "@/lib/platform";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

/**
 * Cancels online orders that were never paid within the payment window and
 * puts their stock back. Runs at checkout (so a shopper never sees stock held
 * by an abandoned payment) and from the cron route. Returns the affected shops.
 */
export async function releaseExpiredOrders(ex: Executor, tenantId?: string): Promise<string[]> {
  const rows = await ex.execute<{ tenant_id: string }>(sql`
    with expired as (
      update ${orders} set status = 'cancelled', updated_at = now()
      where payment_status = 'awaiting' and status = 'pending'
        and created_at < now() - make_interval(mins => ${PAYMENT_WINDOW_MINUTES})
        ${tenantId ? sql`and tenant_id = ${tenantId}` : sql``}
      returning id, tenant_id
    ), restocked as (
      update ${products} p set stock = p.stock + x.qty
      from (
        select oi.product_id, sum(oi.quantity)::int as qty
        from ${orderItems} oi join expired e on e.id = oi.order_id
        group by oi.product_id
      ) x
      where p.id = x.product_id and p.stock is not null
      returning p.id
    )
    select distinct tenant_id from expired`);
  return [...rows].map((r) => r.tenant_id);
}

/**
 * Starts (or restarts) Paystack payment for an online order and returns the
 * URL of Paystack's payment page. Each attempt gets a fresh reference.
 */
export async function startPayment(tenantId: string, orderId: string): Promise<string> {
  const [row] = await db
    .select({
      order: {
        id: orders.id,
        number: orders.number,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        totalMinor: orders.totalMinor,
        platformFeeMinor: orders.platformFeeMinor,
        customerEmail: orders.customerEmail,
        customerPhone: orders.customerPhone,
        createdAt: orders.createdAt,
        method: orders.deliveryMethod,
        subtotalMinor: orders.subtotalMinor,
        discountMinor: orders.discountMinor,
      },
      shop: {
        slug: tenants.slug,
        customDomain: tenants.customDomain,
        subaccount: tenants.paystackSubaccountCode,
        payments: tenants.payments,
        plan: currentPlanSql,
      },
    })
    .from(orders)
    .innerJoin(tenants, eq(tenants.id, orders.tenantId))
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
    .limit(1);

  if (!row) throw new PaystackError("This order doesn't need paying online.");
  // "Pay online instead" on an order the customer meant to pay on pickup/delivery.
  // It stays pay-later until Paystack confirms, so nothing expires or changes meanwhile.
  const switching = row.order.paymentStatus === "on_fulfillment";
  let feeMinor = row.order.platformFeeMinor;
  if (switching) {
    if (!canPayOnlineInstead(row.order, row.shop)) throw new PaystackError("This order can't be paid online.");
    feeMinor = platformFee(row.order.subtotalMinor - row.order.discountMinor, row.shop.plan);
  } else {
    if (row.order.paymentStatus !== "awaiting") throw new PaystackError("This order doesn't need paying online.");
    if (row.order.status === "cancelled" || paymentExpired(row.order.createdAt)) {
      throw new PaystackError("This order expired because payment wasn't completed in time. Please order again.");
    }
  }
  if (!row.shop.subaccount) throw new PaystackError("This shop can't take online payments right now.");

  const reference = paymentReference(row.order.id, randomBytes(4).toString("hex"));
  const { authorization_url } = await initializeTransaction({
    email: paymentEmail(row.order.customerEmail, row.order.customerPhone),
    amountMinor: row.order.totalMinor,
    reference,
    callbackUrl: `${shopBaseUrl(row.shop)}/order/${row.order.id}${row.order.method === "booking" ? "" : "?placed=1"}`,
    subaccount: row.shop.subaccount,
    platformFeeMinor: feeMinor,
    metadata: { order_id: row.order.id, order_number: row.order.number, tenant_id: tenantId },
  });
  await db
    .update(orders)
    .set({ paymentRef: reference, paymentCheckedAt: null, ...(switching ? { platformFeeMinor: feeMinor } : {}) })
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId), eq(orders.paymentStatus, row.order.paymentStatus)));
  return authorization_url;
}

export type PaymentResult =
  /** newlyPaid: this call marked it paid (so it alone sends the new-order alerts). */
  | { status: "paid"; tenantId: string; orderId: string; reinstated: boolean; newlyPaid: boolean; switched?: boolean }
  | { status: "pending" | "failed" | "unknown" };

/**
 * Asks Paystack whether a payment succeeded and, if so, marks the order paid.
 * Safe to call any number of times (callback page + webhook both call it).
 * Never trusts the caller: amount, currency and the receiving subaccount must
 * all match the order before it counts as paid.
 */
export async function confirmPayment(reference: string): Promise<PaymentResult> {
  const orderId = orderIdFromReference(reference);
  if (!orderId) return { status: "unknown" };

  const [row] = await db
    .select({
      tenantId: orders.tenantId,
      paymentStatus: orders.paymentStatus,
      totalMinor: orders.totalMinor,
      paymentRef: orders.paymentRef,
      subaccount: tenants.paystackSubaccountCode,
    })
    .from(orders)
    .innerJoin(tenants, eq(tenants.id, orders.tenantId))
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!row) return { status: "unknown" };
  // A pay-later order is only paid online through "Pay online instead", which stores its reference.
  if (row.paymentStatus === "on_fulfillment" && row.paymentRef !== reference) return { status: "unknown" };
  const paidAlready = { status: "paid", tenantId: row.tenantId, orderId, reinstated: false, newlyPaid: false } as const;
  // Paid, and this is the payment that did it (the return page and the webhook both report it).
  if (row.paymentStatus === "paid" && row.paymentRef === reference) return paidAlready;

  let tx: Awaited<ReturnType<typeof verifyTransaction>>;
  try {
    tx = await verifyTransaction(reference);
  } catch (err) {
    // Paystack has never heard of this reference: not a payment, nothing to retry.
    if (err instanceof PaystackError && (err.status === 400 || err.status === 404)) return { status: "unknown" };
    throw err;
  }
  if (tx.status !== "success") {
    return { status: ["failed", "abandoned", "reversed"].includes(tx.status) ? "failed" : "pending" };
  }
  if (tx.amount !== row.totalMinor || tx.currency !== "GHS" || !row.subaccount || tx.subaccount?.subaccount_code !== row.subaccount) {
    await reportError("payments/mismatch", new Error(`Paystack transaction ${reference} doesn't match its order: got ${tx.amount} ${tx.currency}, expected ${row.totalMinor}`));
    return { status: "failed" };
  }
  // A second successful payment for an order that's already paid: send it back.
  if (row.paymentStatus === "paid") {
    await refundDuplicate({ id: orderId, tenantId: row.tenantId }, reference, tx.amount);
    return paidAlready;
  }

  const result = await db.transaction(async (t) => {
    const [order] = await t
      .select({ status: orders.status, paymentStatus: orders.paymentStatus })
      .from(orders)
      .where(eq(orders.id, orderId))
      .for("update");
    // Another payment for it was confirmed a moment ago.
    if (order.paymentStatus === "paid") return { ...paidAlready, duplicate: true } as const;
    // Switched to paying online, then the shop cancelled before the money came in: send it back.
    if (order.paymentStatus === "on_fulfillment" && (order.status === "cancelled" || order.status === "refunded")) {
      return { status: "failed", cancelledMeanwhile: true } as const;
    }
    const switched = order.paymentStatus === "on_fulfillment";

    // Paid after the payment window closed: the order was cancelled and its
    // stock released. The customer has paid, so bring the order back.
    const reinstated = !switched && order.status === "cancelled";
    await t
      .update(orders)
      .set({ paymentStatus: "paid", paidAt: new Date(), paymentRef: reference, ...(reinstated ? { status: "pending" as const } : {}) })
      .where(eq(orders.id, orderId));
    if (reinstated) {
      await t.execute(sql`
        update ${products} p set stock = greatest(p.stock - x.qty, 0)
        from (select product_id, sum(quantity)::int as qty from ${orderItems} where order_id = ${orderId} group by product_id) x
        where p.id = x.product_id and p.stock is not null`);
    }
    // A booking paid late may have lost its time to someone else. The money is
    // in, so keep the booking and warn the merchant, who can call the customer or refund it.
    let clash = false;
    const [booking] = await t
      .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt, settings: tenants.booking })
      .from(bookings)
      .innerJoin(tenants, eq(tenants.id, bookings.tenantId))
      .where(eq(bookings.orderId, orderId));
    if (booking) {
      const busy = await getBusyTimes(t, row.tenantId, booking.startsAt, booking.endsAt, orderId);
      clash = !hasRoom(busy, booking.startsAt, (booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000, booking.settings.capacity);
    }
    await t.insert(orderEvents).values({
      tenantId: row.tenantId,
      orderId,
      type: "paid",
      note: switched ? "The customer chose to pay online instead of on pickup/delivery" : clash ? "Paid late: this time has since been booked by someone else. Call the customer before accepting." : reinstated ? "Paid after the payment window closed; order restored" : null,
    });
    // A switched order was already announced to the shop: no new-order alerts again.
    return { status: "paid", tenantId: row.tenantId, orderId, reinstated, newlyPaid: !switched, switched } as const;
  });
  if ("cancelledMeanwhile" in result) {
    await refundDuplicate({ id: orderId, tenantId: row.tenantId }, reference, tx.amount, "cancelled");
    return { status: "failed" };
  }
  // Two payments raced each other: the one that lost goes back to the customer.
  if ("duplicate" in result) await refundDuplicate({ id: orderId, tenantId: row.tenantId }, reference, tx.amount);
  return result;
}

/**
 * Customers sometimes pay and close the page, and Paystack's notice can go
 * missing. Every 10 minutes, orders whose payment time is over are checked
 * with Paystack once (or until it stops saying "still going"), for 2 days.
 */
export async function checkUnconfirmedPayments(limit = 25) {
  const due = await db
    .select({ id: orders.id, ref: orders.paymentRef })
    .from(orders)
    .where(
      and(
        isNotNull(orders.paymentRef),
        isNull(orders.paymentCheckedAt),
        or(
          and(
            eq(orders.paymentStatus, "awaiting"),
            lt(orders.createdAt, new Date(Date.now() - PAYMENT_WINDOW_MINUTES * 60_000)),
            gt(orders.createdAt, new Date(Date.now() - 2 * 86_400_000)),
          ),
          // "Pay online instead", started over half an hour ago.
          and(
            eq(orders.paymentStatus, "on_fulfillment"),
            inArray(orders.status, ["pending", "processing", "ready"]),
            lt(orders.updatedAt, new Date(Date.now() - PAYMENT_WINDOW_MINUTES * 60_000)),
          ),
        ),
      ),
    )
    .orderBy(asc(orders.createdAt))
    .limit(limit);
  const paid: { orderId: string; tenantId: string; newlyPaid: boolean; switched?: boolean }[] = [];
  for (const { id, ref } of due) {
    try {
      const result = await confirmPayment(ref!);
      if (result.status === "paid") paid.push(result);
      // "pending": a Mobile Money approval may still come. Ask again next time.
      if (result.status !== "pending") await db.update(orders).set({ paymentCheckedAt: new Date() }).where(eq(orders.id, id));
    } catch (err) {
      await reportError("payments/check", err);
    }
  }
  return { checked: due.length, paid };
}

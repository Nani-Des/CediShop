import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { salesPeriod, type SalesRange } from "@/lib/analytics";

/** Orders that count as sales: not cancelled or refunded, and not still waiting for online payment. */
export const isSale = sql`${orders.status} not in ('cancelled', 'refunded') and ${orders.paymentStatus} <> 'awaiting'`;

/** Figures for the Sales page. `details` adds best sellers and top customers (Pro). */
export async function getSales(tenantId: string, range: SalesRange, details: boolean) {
  const { bucket, buckets, from, previous } = salesPeriod(range);
  const mine = eq(orders.tenantId, tenantId);
  const inPeriod = and(mine, isSale, gte(orders.createdAt, from));
  // `bucket` is one of three fixed words, never user input.
  const start = sql<string>`to_char(date_trunc('${sql.raw(bucket)}', ${orders.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`;
  // What the shop kept: refunds come off.
  const value = sql<number>`coalesce(sum(${orders.totalMinor} - ${orders.refundedMinor}), 0)::float8`;
  const n = sql<number>`count(*)::int`;

  const [rows, [before], bestSellers, topCustomers] = await Promise.all([
    db
      .select({ start, n, valueMinor: value, discountMinor: sql<number>`coalesce(sum(${orders.discountMinor}), 0)::float8` })
      .from(orders)
      .where(inPeriod)
      .groupBy(start),
    db
      .select({ n, valueMinor: value })
      .from(orders)
      .where(and(mine, isSale, gte(orders.createdAt, previous.from), lt(orders.createdAt, previous.to))),
    details
      ? db
          .select({
            name: sql<string>`max(${orderItems.name})`,
            quantity: sql<number>`sum(${orderItems.quantity})::int`,
            valueMinor: sql<number>`sum(${orderItems.quantity} * ${orderItems.unitPriceMinor})::float8`,
          })
          .from(orderItems)
          .innerJoin(orders, eq(orders.id, orderItems.orderId))
          .where(inPeriod)
          // Deleted products have no id left, but still have the name they were sold under.
          .groupBy(sql`coalesce(${orderItems.productId}::text, ${orderItems.name})`)
          .orderBy(desc(sql`sum(${orderItems.quantity} * ${orderItems.unitPriceMinor})`))
          .limit(10)
      : [],
    details
      ? db
          .select({ name: sql<string>`max(${orders.customerName})`, phone: orders.customerPhone, n, valueMinor: value })
          .from(orders)
          .where(inPeriod)
          .groupBy(orders.customerPhone)
          .orderBy(desc(sql`sum(${orders.totalMinor} - ${orders.refundedMinor})`))
          .limit(10)
      : [],
  ]);

  const byStart = new Map(rows.map((r) => [r.start, r]));
  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + pick(r), 0);
  return {
    columns: buckets.map((b) => ({ ...b, orders: byStart.get(b.key)?.n ?? 0, valueMinor: byStart.get(b.key)?.valueMinor ?? 0 })),
    orders: sum((r) => r.n),
    valueMinor: sum((r) => r.valueMinor),
    discountMinor: sum((r) => r.discountMinor),
    before,
    bestSellers,
    topCustomers,
  };
}

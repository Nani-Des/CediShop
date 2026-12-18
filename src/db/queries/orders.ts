import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/order-status";

/** Merchant-dashboard order queries. Not cached; always scoped by tenantId. */

export { ORDER_STATUS_LABELS, type OrderStatus };
export const isOrderStatus = (s: unknown): s is OrderStatus => typeof s === "string" && s in ORDER_STATUS_LABELS;

/**
 * Order list filters. "awaiting" = online orders whose payment hasn't been
 * confirmed — kept out of "New" so merchants only prepare orders they can trust.
 */
export type OrderFilter = OrderStatus | "awaiting";
export const isOrderFilter = (s: unknown): s is OrderFilter => s === "awaiting" || isOrderStatus(s);

function filterWhere(filter: OrderFilter | undefined) {
  if (!filter) return undefined;
  if (filter === "awaiting") return and(eq(orders.status, "pending"), eq(orders.paymentStatus, "awaiting"));
  if (filter === "pending") return and(eq(orders.status, "pending"), ne(orders.paymentStatus, "awaiting"));
  // Refunded orders are cancelled ones that had been paid online.
  if (filter === "cancelled") return inArray(orders.status, ["cancelled", "refunded"]);
  return eq(orders.status, filter);
}

export async function listOrders(tenantId: string, opts: { filter?: OrderFilter } = {}) {
  return db
    .select({
      id: orders.id,
      number: orders.number,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      totalMinor: orders.totalMinor,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      deliveryMethod: orders.deliveryMethod,
      createdAt: orders.createdAt,
      // Table names written out: in a one-table select Drizzle drops them, and a bare "id" would mean order_items.id.
      itemCount: sql<number>`(select coalesce(sum(i.quantity), 0)::int from ${orderItems} i where i.order_id = ${orders}.id)`,
    })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), filterWhere(opts.filter)))
    .orderBy(desc(orders.createdAt))
    .limit(200);
}

export type OrderRow = Awaited<ReturnType<typeof listOrders>>[number];

/** How many orders match each filter (for filter tabs and the dashboard home). */
export async function countOrders(tenantId: string) {
  const rows = await db
    .select({ status: orders.status, paymentStatus: orders.paymentStatus, n: count() })
    .from(orders)
    .where(eq(orders.tenantId, tenantId))
    .groupBy(orders.status, orders.paymentStatus);
  const counts: Partial<Record<OrderFilter, number>> & { all: number } = { all: 0 };
  for (const r of rows) {
    const key: OrderFilter =
      r.status === "pending" && r.paymentStatus === "awaiting" ? "awaiting" : r.status === "refunded" ? "cancelled" : r.status;
    counts[key] = (counts[key] ?? 0) + r.n;
    counts.all += r.n;
  }
  return counts;
}

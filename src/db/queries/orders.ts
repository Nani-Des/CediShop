import { and, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";

/** Merchant-dashboard order queries. Not cached; always scoped by tenantId. */

export const ORDER_STATUS_LABELS = {
  pending: "New",
  paid: "Paid",
  processing: "Preparing",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS_LABELS;
export const isOrderStatus = (s: unknown): s is OrderStatus => typeof s === "string" && s in ORDER_STATUS_LABELS;

export async function listOrders(tenantId: string, opts: { status?: OrderStatus } = {}) {
  return db
    .select({
      id: orders.id,
      number: orders.number,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      totalMinor: orders.totalMinor,
      status: orders.status,
      deliveryMethod: orders.deliveryMethod,
      createdAt: orders.createdAt,
      itemCount: sql<number>`(select coalesce(sum(${orderItems.quantity}), 0)::int from ${orderItems} where ${orderItems.orderId} = ${orders.id})`,
    })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), opts.status ? eq(orders.status, opts.status) : undefined))
    .orderBy(desc(orders.createdAt))
    .limit(200);
}

export type OrderRow = Awaited<ReturnType<typeof listOrders>>[number];

/** How many orders are in each status (for filter tabs and the dashboard home). */
export async function countOrdersByStatus(tenantId: string) {
  const rows = await db
    .select({ status: orders.status, n: count() })
    .from(orders)
    .where(eq(orders.tenantId, tenantId))
    .groupBy(orders.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<OrderStatus, number>>;
}

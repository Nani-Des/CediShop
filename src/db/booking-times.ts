import { and, eq, gt, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, orders } from "@/db/schema";
import type { Interval } from "@/lib/booking";
import { PAYMENT_WINDOW_MINUTES } from "@/lib/payments";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Times already taken in [from, to). Cancelled and finished bookings don't
 * count, nor do online ones whose payment window has run out (they're free
 * again at once, without waiting for the cleanup job).
 */
export async function getBusyTimes(ex: typeof db | Tx, tenantId: string, from: Date, to: Date, exceptOrderId?: string): Promise<Interval[]> {
  return ex
    .select({ start: bookings.startsAt, end: bookings.endsAt })
    .from(bookings)
    .innerJoin(orders, eq(orders.id, bookings.orderId))
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        lt(bookings.startsAt, to),
        gt(bookings.endsAt, from),
        notInArray(orders.status, ["cancelled", "refunded", "completed"]),
        or(ne(orders.paymentStatus, "awaiting"), sql`${orders.createdAt} >= now() - make_interval(mins => ${PAYMENT_WINDOW_MINUTES})`),
        exceptOrderId ? ne(bookings.orderId, exceptOrderId) : undefined,
      ),
    );
}

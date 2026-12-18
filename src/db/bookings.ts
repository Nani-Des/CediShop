import { and, asc, desc, eq, gte, lt, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { getBusyTimes } from "@/db/booking-times";
import { CheckoutError, createOrder, openOrder } from "@/db/orders";
import { bookings, orderItems, orders, products } from "@/db/schema";
import { availability, DEFAULT_DURATION, isBookable, isRealSlot, parseSlot, type BookingSettings } from "@/lib/booking";
import type { BookingInput } from "@/lib/validation";

const DAY_MS = 86_400_000;

/** Free days and times for a service, right now. */
export async function getAvailability(tenantId: string, settings: BookingSettings, durationMinutes: number) {
  const now = new Date();
  const busy = await getBusyTimes(db, tenantId, now, new Date(now.getTime() + (settings.horizonDays + 2) * DAY_MS));
  return availability(settings, durationMinutes, busy, now);
}

/**
 * Books a service: an order for that one service plus its reserved time, in
 * one transaction. openOrder() locks the shop's row, so two customers going
 * for the last place are handled one after the other: the second is refused.
 */
export async function placeBooking(tenantId: string, input: BookingInput) {
  return db.transaction(async (tx) => {
    const { shop, online } = await openOrder(tx, tenantId, input.payment, "booking");

    const [service] = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, input.productId), eq(products.tenantId, tenantId), eq(products.isActive, true), eq(products.type, "service")))
      .limit(1);
    if (!service) throw new CheckoutError("This service is no longer available.");
    if (service.priceMinor !== input.expectedPrice) {
      throw new CheckoutError("The price of this service has just changed. Please check it and book again.");
    }
    const location = service.serviceLocation ?? "shop";
    if (location === "customer" && (input.address ?? "").length < 5) {
      throw new CheckoutError("Tell us where to come: hall, room, landmark", false, "address");
    }

    if (!isRealSlot(input.slot)) throw new CheckoutError("Pick a day and time.", false, "slot");
    const duration = service.durationMinutes ?? DEFAULT_DURATION;
    const startsAt = parseSlot(input.slot);
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    const busy = await getBusyTimes(tx, tenantId, startsAt, endsAt);
    if (!isBookable(shop.booking, input.slot, duration, busy, new Date())) {
      throw new CheckoutError("That time isn't free any more. Please pick another one.", false, "slot");
    }

    const order = await createOrder(tx, {
      tenantId,
      shop,
      online,
      contact: input,
      lines: [{ product: service, quantity: 1 }],
      method: "booking",
      deliveryFeeMinor: 0,
      address: location === "customer" ? input.address : null,
    });
    await tx.insert(bookings).values({ tenantId, orderId: order.id, startsAt, endsAt, location });
    return order;
  });
}

/** The shop's agenda. Cancelled bookings are left out; they stay under Orders. */
export async function listBookings(tenantId: string, view: "upcoming" | "past") {
  const now = new Date();
  return db
    .select({
      orderId: orders.id,
      number: orders.number,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      address: orders.deliveryAddress,
      service: orderItems.name,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      location: bookings.location,
    })
    .from(bookings)
    .innerJoin(orders, eq(orders.id, bookings.orderId))
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        notInArray(orders.status, ["cancelled", "refunded"]),
        view === "upcoming" ? gte(bookings.endsAt, now) : lt(bookings.endsAt, now),
      ),
    )
    .orderBy(view === "upcoming" ? asc(bookings.startsAt) : desc(bookings.startsAt))
    .limit(200);
}

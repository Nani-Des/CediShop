import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { checkDiscount } from "@/db/discounts";
import { currentPlanSql } from "@/db/plan-sql";
import { bookings, customers, notifications, orderEvents, orderItems, orders, products, tenants, users } from "@/db/schema";
import { releaseExpiredOrders } from "@/db/payments";
import { RefundError, requestRefund } from "@/db/refunds";
import { availableMethods, deliveryFeeFor } from "@/lib/fulfillment";
import { formatMoney } from "@/lib/money";
import { availablePayments, PAY_ON_FULFILLMENT, PAYSTACK, platformFee, type PaymentChoice } from "@/lib/payments";
import { canTransition, cancelledStatus, type OrderStatus } from "@/lib/order-status";
import { paystackConfigured } from "@/lib/paystack";
import type { CheckoutInput } from "@/lib/validation";

/** A problem the shopper can fix (sold out, price changed…). The message is shown to them. */
export class CheckoutError extends Error {
  constructor(
    message: string,
    /** True when the cart in the browser is out of date and should be refreshed. */
    readonly cartChanged = false,
    /** The form field the message belongs to, if any. */
    readonly field?: string,
  ) {
    super(message);
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type OpenShop = Awaited<ReturnType<typeof openOrder>>["shop"];

/**
 * First step of every order and booking. Takes the shop's next order number:
 * the row lock also queues concurrent checkouts for the same shop, keeping
 * numbers gap-free. Then checks the shop offers the chosen way to pay.
 */
export async function openOrder(tx: Tx, tenantId: string, payment: PaymentChoice, kind: "order" | "booking" = "order") {
  const [shop] = await tx
    .update(tenants)
    .set({ nextOrderNumber: sql`${tenants.nextOrderNumber} + 1` })
    .where(and(eq(tenants.id, tenantId), eq(tenants.status, "active")))
    .returning({
      number: sql<number>`${tenants.nextOrderNumber} - 1`,
      fulfillment: tenants.fulfillment,
      payments: tenants.payments,
      plan: currentPlanSql,
      subaccount: tenants.paystackSubaccountCode,
      booking: tenants.booking,
    });
  if (!shop) throw new CheckoutError(`This shop isn't taking ${kind}s right now.`);

  // Free stock held by online orders whose payment was abandoned.
  await releaseExpiredOrders(tx, tenantId);

  const online = payment === "online";
  if (!availablePayments(shop.payments, Boolean(shop.subaccount) && paystackConfigured()).includes(payment)) {
    throw new CheckoutError(online ? "Online payment isn't available right now. Please choose another way to pay." : `Please pay online for this ${kind}.`);
  }
  return { shop, online };
}

/**
 * Last step: applies the discount code, remembers the customer and saves the
 * order with its lines (name and price snapshotted).
 */
export async function createOrder(
  tx: Tx,
  o: {
    tenantId: string;
    shop: OpenShop;
    online: boolean;
    contact: { name: string; phone: string; email: string | null; notes: string | null; code: string | null; expectedTotal?: number };
    lines: { product: { id: string; name: string; priceMinor: number }; quantity: number }[];
    method: "pickup" | "delivery" | "booking";
    deliveryFeeMinor: number;
    address: string | null;
  },
) {
  const { tenantId, shop, contact, lines, deliveryFeeMinor } = o;
  const subtotalMinor = lines.reduce((sum, l) => sum + l.product.priceMinor * l.quantity, 0);

  const discount = contact.code ? await checkDiscount(tx, tenantId, contact.code, subtotalMinor, contact.phone) : null;
  if (discount && "error" in discount) throw new CheckoutError(discount.error, false, "code");
  const discountMinor = discount?.discountMinor ?? 0;
  const totalMinor = subtotalMinor - discountMinor + deliveryFeeMinor;
  // E.g. the shop changed its delivery fee, or replaced the code, while the customer was filling in the form.
  if (contact.expectedTotal !== undefined && contact.expectedTotal !== totalMinor) {
    throw new CheckoutError(`The total is now ${formatMoney(totalMinor)}. Please check it and try again.${discount ? " If you still see another total, remove the code and apply it again." : ""}`);
  }
  // Nothing left to pay: there is no payment to send the customer to.
  const online = o.online && totalMinor > 0;

  // One customer record per phone number, per shop.
  const [customer] = await tx
    .insert(customers)
    .values({ tenantId, name: contact.name, phone: contact.phone, email: contact.email })
    .onConflictDoUpdate({
      target: [customers.tenantId, customers.phone],
      set: { name: contact.name, email: sql`coalesce(excluded.email, ${customers.email})` },
    })
    .returning({ id: customers.id });

  const [order] = await tx
    .insert(orders)
    .values({
      tenantId,
      number: shop.number,
      customerId: customer.id,
      customerName: contact.name,
      customerPhone: contact.phone,
      customerEmail: contact.email,
      status: "pending",
      subtotalMinor,
      deliveryFeeMinor,
      discountMinor,
      discountCode: discount?.rule.code ?? null,
      discountCodeId: discount?.id ?? null,
      totalMinor,
      paymentProvider: online ? PAYSTACK : PAY_ON_FULFILLMENT,
      // Online orders wait for Paystack to confirm; stock (or the time) stays held meanwhile.
      paymentStatus: online ? "awaiting" : "on_fulfillment",
      platformFeeMinor: online ? platformFee(subtotalMinor - discountMinor, shop.plan) : 0,
      deliveryMethod: o.method,
      deliveryAddress: o.address,
      notes: contact.notes,
    })
    .returning({ id: orders.id, number: orders.number, paymentStatus: orders.paymentStatus });

  await tx.insert(orderItems).values(
    lines.map(({ product, quantity }) => ({
      orderId: order.id,
      tenantId,
      productId: product.id,
      name: product.name,
      unitPriceMinor: product.priceMinor,
      quantity,
    })),
  );
  await tx.insert(orderEvents).values({ tenantId, orderId: order.id, type: "placed" });
  return order;
}

/**
 * Turns a cart into an order, atomically. Everything the shopper sent is
 * re-checked against the database: prices come from `products`, never from
 * the browser; stock is reserved with a conditional UPDATE, so two shoppers
 * can't both buy the last item; the order number comes from a per-shop counter.
 * If any step fails, the whole transaction rolls back (including the number).
 */
export async function placeOrder(tenantId: string, input: CheckoutInput) {
  return db.transaction(async (tx) => {
    const { shop, online } = await openOrder(tx, tenantId, input.payment);
    if (!availableMethods(shop.fulfillment).includes(input.method)) {
      throw new CheckoutError(`${input.method === "delivery" ? "Delivery" : "Pickup"} isn't available. Please choose another option.`);
    }
    const deliveryFeeMinor = input.method === "delivery" ? deliveryFeeFor(shop.fulfillment, input.zone) : 0;
    if (deliveryFeeMinor === null) throw new CheckoutError("Choose the area to deliver to.", false, "zone");
    const zone = shop.fulfillment.delivery.zones?.length ? `${input.zone}: ` : "";

    // Current prices and availability — only this shop's visible products.
    // Services aren't sold through the cart: they're booked (db/bookings.ts).
    const ids = input.items.map((i) => i.productId);
    const rows = await tx
      .select({ id: products.id, name: products.name, priceMinor: products.priceMinor, stock: products.stock })
      .from(products)
      .where(and(eq(products.tenantId, tenantId), eq(products.isActive, true), eq(products.type, "good"), inArray(products.id, ids)));
    const byId = new Map(rows.map((r) => [r.id, r]));

    const lines = input.items.map((item) => {
      const product = byId.get(item.productId);
      if (!product) throw new CheckoutError("Something in your cart is no longer available. We've updated your cart.", true);
      return { product, quantity: item.quantity };
    });

    const subtotalMinor = lines.reduce((sum, l) => sum + l.product.priceMinor * l.quantity, 0);
    if (subtotalMinor !== input.expectedSubtotal) {
      throw new CheckoutError("Some prices have changed since you added them. Please check your cart and try again.", true);
    }

    // Reserve stock (tracked items only). Fails if someone else just bought it.
    for (const { product, quantity } of lines) {
      if (product.stock === null) continue;
      const [reserved] = await tx
        .update(products)
        .set({ stock: sql`${products.stock} - ${quantity}` })
        .where(and(eq(products.id, product.id), eq(products.tenantId, tenantId), or(isNull(products.stock), gte(products.stock, quantity))))
        .returning({ stock: products.stock });
      if (!reserved) {
        const left = product.stock;
        throw new CheckoutError(
          left > 0 ? `Only ${left} “${product.name}” left. Please lower the quantity.` : `“${product.name}” just sold out. We've updated your cart.`,
          true,
        );
      }
    }

    return createOrder(tx, {
      tenantId,
      shop,
      online,
      contact: input,
      lines,
      method: input.method,
      deliveryFeeMinor,
      // The area goes in front of the address, so it shows wherever the address does.
      address: input.method === "delivery" ? `${zone}${input.address}` : null,
    });
  });
}

/** Fresh data for the items in a shopper's cart (prices, stock, availability). */
export async function getCartProducts(tenantId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      priceMinor: products.priceMinor,
      stock: products.stock,
      images: products.images,
      type: products.type,
    })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.isActive, true), eq(products.type, "good"), inArray(products.id, ids)));
}

/** One order with its lines, only if it belongs to `tenantId`. */
export async function getOrder(tenantId: string, orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
    .limit(1);
  if (!order) return null;
  const [items, [booking], [cancel]] = await Promise.all([
    db.select().from(orderItems).where(and(eq(orderItems.orderId, order.id), eq(orderItems.tenantId, tenantId))),
    db
      .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt, location: bookings.location })
      .from(bookings)
      .where(and(eq(bookings.orderId, order.id), eq(bookings.tenantId, tenantId))),
    // The reason the shop gave when cancelling (shown to the customer).
    order.status === "cancelled" || order.status === "refunded"
      ? db
          .select({ note: orderEvents.note })
          .from(orderEvents)
          .where(and(eq(orderEvents.orderId, order.id), inArray(orderEvents.status, ["cancelled", "refunded"])))
          .orderBy(desc(orderEvents.createdAt))
          .limit(1)
      : Promise.resolve([]),
  ]);
  return { ...order, items, booking: booking ?? null, cancelReason: cancel?.note ?? null };
}

// ─── Merchant: moving orders along ──────────────────────────────────────────

/** A status change the merchant can't make (shown to them). */
export class OrderActionError extends Error {}

/**
 * Moves an order to `to` (see lib/order-status.ts for the allowed steps).
 * Cancelling puts tracked stock back and, for an order paid online, refunds
 * it through Paystack first — if the refund fails, nothing changes.
 * The row lock stops two staff members (or double clicks) acting at once.
 */
export async function changeOrderStatus(
  tenantId: string,
  orderId: string,
  to: OrderStatus,
  opts: { actorId: string; reason?: string | null },
): Promise<{ status: OrderStatus; refunded: boolean; method: string | null }> {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select({
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        paymentRef: orders.paymentRef,
        method: orders.deliveryMethod,
        totalMinor: orders.totalMinor,
        refundedMinor: orders.refundedMinor,
      })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
      .for("update");
    if (!order) throw new OrderActionError("We couldn't find that order.");
    if (!canTransition(order.status, to, order.paymentStatus, order.method)) {
      throw new OrderActionError(
        order.paymentStatus === "awaiting"
          ? "This order isn't paid yet. You can act on it once the customer pays."
          : "This order has already moved on. Refresh to see its latest status.",
      );
    }

    let status = to;
    let refunded = false;
    if (to === "cancelled") {
      status = cancelledStatus(order.paymentStatus);
      if (status === "refunded") {
        // What hasn't been refunded already.
        const left = order.totalMinor - order.refundedMinor;
        if (left > 0) {
          try {
            await requestRefund(tx, { id: orderId, tenantId, paymentRef: order.paymentRef }, left, opts.reason ?? null, opts.actorId);
          } catch (err) {
            if (err instanceof RefundError) throw new OrderActionError(`${err.message} The order wasn't cancelled.`);
            throw err;
          }
          refunded = true;
        }
      }
      // Back on the shelf.
      await tx.execute(sql`
        update ${products} p set stock = p.stock + x.qty
        from (select product_id, sum(quantity)::int as qty from ${orderItems} where order_id = ${orderId} group by product_id) x
        where p.id = x.product_id and p.tenant_id = ${tenantId} and p.stock is not null`);
    }

    await tx.update(orders).set({ status }).where(eq(orders.id, orderId));
    await tx.insert(orderEvents).values({ tenantId, orderId, type: "status", status, note: opts.reason ?? null, actorId: opts.actorId });
    return { status, refunded, method: order.method };
  });
}

/** An order's history for the dashboard: what happened, and the messages sent. */
export async function getOrderHistory(tenantId: string, orderId: string) {
  const [events, sent] = await Promise.all([
    db
      .select({
        id: orderEvents.id,
        type: orderEvents.type,
        status: orderEvents.status,
        note: orderEvents.note,
        createdAt: orderEvents.createdAt,
        actor: users.name,
        actorEmail: users.email,
      })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.actorId))
      .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.tenantId, tenantId)))
      .orderBy(asc(orderEvents.createdAt)),
    db
      .select({
        id: notifications.id,
        channel: notifications.channel,
        template: notifications.template,
        recipient: notifications.recipient,
        status: notifications.status,
        error: notifications.error,
        nextAttemptAt: notifications.nextAttemptAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(and(eq(notifications.orderId, orderId), eq(notifications.tenantId, tenantId)))
      .orderBy(asc(notifications.createdAt)),
  ]);
  return { events, notifications: sent };
}

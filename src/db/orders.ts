import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, orderItems, orders, products, tenants } from "@/db/schema";
import { availableMethods, PAY_ON_FULFILLMENT } from "@/lib/fulfillment";
import type { CheckoutInput } from "@/lib/validation";

/** A problem the shopper can fix (sold out, price changed…). The message is shown to them. */
export class CheckoutError extends Error {
  constructor(
    message: string,
    /** True when the cart in the browser is out of date and should be refreshed. */
    readonly cartChanged = false,
  ) {
    super(message);
  }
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
    // 1. Take this shop's next order number. The row lock also queues
    //    concurrent checkouts for the same shop, keeping numbers gap-free.
    const [shop] = await tx
      .update(tenants)
      .set({ nextOrderNumber: sql`${tenants.nextOrderNumber} + 1` })
      .where(and(eq(tenants.id, tenantId), eq(tenants.status, "active")))
      .returning({ number: sql<number>`${tenants.nextOrderNumber} - 1`, fulfillment: tenants.fulfillment });
    if (!shop) throw new CheckoutError("This shop isn't taking orders right now.");

    if (!availableMethods(shop.fulfillment).includes(input.method)) {
      throw new CheckoutError(`${input.method === "delivery" ? "Delivery" : "Pickup"} isn't available. Please choose another option.`);
    }

    // 2. Current prices and availability — only this shop's visible products.
    const ids = input.items.map((i) => i.productId);
    const rows = await tx
      .select({ id: products.id, name: products.name, priceMinor: products.priceMinor, stock: products.stock })
      .from(products)
      .where(and(eq(products.tenantId, tenantId), eq(products.isActive, true), inArray(products.id, ids)));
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

    // 3. Reserve stock (tracked items only). Fails if someone else just bought it.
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

    // 4. Remember the customer (one record per phone number, per shop).
    const [customer] = await tx
      .insert(customers)
      .values({ tenantId, name: input.name, phone: input.phone, email: input.email })
      .onConflictDoUpdate({
        target: [customers.tenantId, customers.phone],
        set: { name: input.name, email: sql`coalesce(excluded.email, ${customers.email})` },
      })
      .returning({ id: customers.id });

    // 5. The order and its lines (name and price snapshotted).
    const deliveryFeeMinor = input.method === "delivery" ? shop.fulfillment.delivery.feeMinor : 0;
    const [order] = await tx
      .insert(orders)
      .values({
        tenantId,
        number: shop.number,
        customerId: customer.id,
        customerName: input.name,
        customerPhone: input.phone,
        customerEmail: input.email,
        status: "pending",
        subtotalMinor,
        deliveryFeeMinor,
        totalMinor: subtotalMinor + deliveryFeeMinor,
        paymentProvider: PAY_ON_FULFILLMENT,
        deliveryMethod: input.method,
        deliveryAddress: input.method === "delivery" ? input.address : null,
        notes: input.notes,
      })
      .returning({ id: orders.id, number: orders.number });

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

    return order;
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
    .where(and(eq(products.tenantId, tenantId), eq(products.isActive, true), inArray(products.id, ids)));
}

/** One order with its lines, only if it belongs to `tenantId`. */
export async function getOrder(tenantId: string, orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
    .limit(1);
  if (!order) return null;
  const items = await db.select().from(orderItems).where(and(eq(orderItems.orderId, order.id), eq(orderItems.tenantId, tenantId)));
  return { ...order, items };
}

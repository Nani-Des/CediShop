"use server";

import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { notifyNewOrder } from "@/db/notify";
import { placeBooking } from "@/db/bookings";
import { checkDiscount } from "@/db/discounts";
import { CheckoutError, getCartProducts, placeOrder } from "@/db/orders";
import { startPayment } from "@/db/payments";
import { anyOverLimit, clientIp, overLimit, TOO_MANY } from "@/db/rate-limit";
import { getShop, tenantTag } from "@/db/queries/storefront";
import type { DiscountRule } from "@/lib/discounts";
import { PaystackError } from "@/lib/paystack";
import { resolveHost } from "@/lib/platform";
import { bookingSchema, checkoutSchema, formValues, MAX_CART_LINES, type FormState } from "@/lib/validation";

/*
 * Shopper-facing Server Actions. There is no login on storefronts, so the
 * shop is always worked out from the request's hostname (exactly as the proxy
 * does) — never from anything in the form.
 */

async function currentShop() {
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0] || h.get("host");
  const target = resolveHost(host);
  if (target.kind !== "store") return null;
  return getShop(target.site);
}

export type CartProduct = Awaited<ReturnType<typeof getCartProducts>>[number];

/** Current prices/stock for the products in a cart. Unknown or hidden products are simply left out. */
export async function refreshCart(productIds: string[]): Promise<CartProduct[]> {
  const shop = await currentShop();
  const ids = z.array(z.uuid()).max(MAX_CART_LINES).safeParse(productIds);
  if (!shop || !ids.success) return [];
  return getCartProducts(shop.id, ids.data);
}

/** "Apply" next to a discount code: shows what it takes off. Placing the order checks it again. */
export async function applyDiscount(code: string, subtotalMinor: number): Promise<{ error: string } | { rule: DiscountRule }> {
  const shop = await currentShop();
  const input = z.tuple([z.string().max(40), z.number().int().nonnegative()]).safeParse([code, subtotalMinor]);
  if (!shop || !input.success) return { error: "This code doesn't work. Check the spelling." };
  // Stops someone trying every possible code.
  if (await overLimit("discountIp", `${shop.id}:${await clientIp()}`)) return { error: TOO_MANY };
  const result = await checkDiscount(db, shop.id, ...input.data);
  return "error" in result ? result : { rule: result.rule };
}

/**
 * Orders hold stock, bookings hold a time, and both send a text. The phone
 * limit counts across all shops, so nobody can flood someone else's phone.
 */
async function tooManyOrders(shopId: string, phone: string) {
  return anyOverLimit(["orderIp", `${shopId}:${await clientIp()}`], ["orderPhone", phone]);
}

export type CheckoutState = FormState & { cartChanged?: boolean };

export async function checkout(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const values = formValues(formData, ["items", "expectedSubtotal", "website"]);
  const shop = await currentShop();
  if (!shop) return { error: "This shop isn't available.", values };

  const parsed = checkoutSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors = z.flattenError(parsed.error).fieldErrors as Record<string, string[]>;
    const cartError = fieldErrors.items?.[0] ?? fieldErrors.website?.[0] ?? fieldErrors.expectedSubtotal?.[0];
    if (cartError) return { error: cartError, values };
    // Safety net: an error on a field the form doesn't show must still be visible.
    const shown = new Set(["name", "phone", "email", "method", "zone", "payment", "address", "notes", "code"]);
    const hidden = Object.keys(fieldErrors).find((k) => !shown.has(k));
    if (hidden) return { error: "Something went wrong with your order details. Please refresh and try again.", values };
    return { fieldErrors, values };
  }

  if (await tooManyOrders(shop.id, parsed.data.phone)) return { error: TOO_MANY, values };

  let order: Awaited<ReturnType<typeof placeOrder>>;
  try {
    order = await placeOrder(shop.id, parsed.data);
  } catch (err) {
    if (!(err instanceof CheckoutError)) throw err;
    // Re-render with the delivery prices available right now.
    refresh();
    return err.field ? { fieldErrors: { [err.field]: [err.message] }, values } : { error: err.message, cartChanged: err.cartChanged, values };
  }
  // Stock just changed: refresh the shop's cached pages ("Only 3 left", "Sold out").
  updateTag(tenantTag(shop.id));

  // ?placed=1 tells the receipt page to empty the cart (only on this first visit).
  return finishOrder(shop.id, order, "placed=1");
}

/** An order or booking was just saved: send the customer to Paystack, or straight to the receipt. */
async function finishOrder(shopId: string, order: { id: string; paymentStatus: string }, query = ""): Promise<never> {
  if (order.paymentStatus === "awaiting") {
    // Off to Paystack; it sends the shopper back to the receipt page afterwards.
    // If Paystack can't be reached, the receipt page offers "Pay now" to retry.
    const payUrl = await startPayment(shopId, order.id).catch((err) => {
      if (err instanceof PaystackError) return null;
      throw err;
    });
    redirect(payUrl ?? `/order/${order.id}?payment=error${query && `&${query}`}`);
  }
  // Paying in person: the order is live now. (Online orders alert once paid.)
  after(() => notifyNewOrder(order.id));
  redirect(`/order/${order.id}${query && `?${query}`}`);
}

/** Service page → "Book a time". */
export async function book(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["website"]);
  const shop = await currentShop();
  if (!shop) return { error: "This shop isn't available.", values };

  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors = z.flattenError(parsed.error).fieldErrors as Record<string, string[]>;
    // Errors on fields the form doesn't show must still be visible.
    if (fieldErrors.website || fieldErrors.productId || fieldErrors.expectedPrice || fieldErrors.payment) {
      return { error: "Something went wrong with your booking. Please refresh and try again.", values };
    }
    return { fieldErrors, values };
  }

  if (await tooManyOrders(shop.id, parsed.data.phone)) return { error: TOO_MANY, values };

  let order: Awaited<ReturnType<typeof placeBooking>>;
  try {
    order = await placeBooking(shop.id, parsed.data);
  } catch (err) {
    if (!(err instanceof CheckoutError)) throw err;
    // Re-render with the times (and price) available right now.
    refresh();
    return err.field ? { fieldErrors: { [err.field]: [err.message] }, values } : { error: err.message, values };
  }
  return finishOrder(shop.id, order);
}

/** Receipt page → "Pay now": a new Paystack attempt for an unpaid online order. */
export async function payOrder(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const shop = await currentShop();
  const orderId = z.uuid().safeParse(formData.get("orderId"));
  if (!shop || !orderId.success) return { error: "This order can't be paid here." };
  if (await overLimit("payOrder", orderId.data)) return { error: TOO_MANY };
  let payUrl: string;
  try {
    payUrl = await startPayment(shop.id, orderId.data);
  } catch (err) {
    if (err instanceof PaystackError) return { error: err.message };
    throw err;
  }
  redirect(payUrl);
}

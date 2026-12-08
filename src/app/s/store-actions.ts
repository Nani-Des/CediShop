"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CheckoutError, getCartProducts, placeOrder } from "@/db/orders";
import { getShop, tenantTag } from "@/db/queries/storefront";
import { resolveHost } from "@/lib/platform";
import { checkoutSchema, formValues, MAX_CART_LINES, type FormState } from "@/lib/validation";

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
    const shown = new Set(["name", "phone", "email", "method", "address", "notes"]);
    const hidden = Object.keys(fieldErrors).find((k) => !shown.has(k));
    if (hidden) return { error: "Something went wrong with your order details. Please refresh and try again.", values };
    return { fieldErrors, values };
  }

  let order: { id: string; number: number };
  try {
    order = await placeOrder(shop.id, parsed.data);
  } catch (err) {
    if (err instanceof CheckoutError) return { error: err.message, cartChanged: err.cartChanged, values };
    throw err;
  }
  // Stock just changed: refresh the shop's cached pages ("Only 3 left", "Sold out").
  updateTag(tenantTag(shop.id));
  // ?placed=1 tells the receipt page to empty the cart (only on this first visit).
  redirect(`/order/${order.id}?placed=1`);
}

/**
 * How a shop's customers receive their orders. Stored on tenants.fulfillment.
 * Simple on purpose: pickup and/or delivery with one flat fee. Delivery zones
 * (different fees per area) come with Module 11.
 */
export type Fulfillment = {
  pickup: { enabled: boolean; instructions?: string };
  delivery: { enabled: boolean; feeMinor: number; note?: string };
};

export const DEFAULT_FULFILLMENT: Fulfillment = {
  pickup: { enabled: true },
  delivery: { enabled: false, feeMinor: 0 },
};

export type DeliveryMethod = "pickup" | "delivery";

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  pickup: "Pickup",
  delivery: "Delivery",
};

/** Methods the shop currently offers. Falls back to pickup so checkout is never a dead end. */
export function availableMethods(f: Fulfillment | null | undefined): DeliveryMethod[] {
  const methods: DeliveryMethod[] = [];
  if (f?.pickup?.enabled) methods.push("pickup");
  if (f?.delivery?.enabled) methods.push("delivery");
  return methods.length ? methods : ["pickup"];
}

/** payment_provider for orders the customer pays the shop for directly (cash/MoMo on pickup or delivery). */
export const PAY_ON_FULFILLMENT = "pay_on_fulfillment";

/**
 * How a shop's customers receive their orders. Stored on tenants.fulfillment.
 * Pickup and/or delivery. Delivery has one price (`feeMinor`), or a list of
 * areas with their own price, from which the customer picks.
 */
export type DeliveryZone = { name: string; feeMinor: number };
export const MAX_ZONES = 40;

export type Fulfillment = {
  pickup: { enabled: boolean; instructions?: string };
  delivery: { enabled: boolean; feeMinor: number; zones?: DeliveryZone[]; note?: string };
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

/** What delivery costs, or null when the shop has areas and `zone` isn't one of them. */
export function deliveryFeeFor(f: Fulfillment, zone: string | null | undefined): number | null {
  if (!f.delivery.zones?.length) return f.delivery.feeMinor;
  return f.delivery.zones.find((z) => z.name === zone)?.feeMinor ?? null;
}

/** payment_provider for orders the customer pays the shop for directly (cash/MoMo on pickup or delivery). */
export const PAY_ON_FULFILLMENT = "pay_on_fulfillment";

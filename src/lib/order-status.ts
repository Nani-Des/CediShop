/**
 * The order workflow, as merchants see it:
 *
 *   New (pending) → Preparing (processing) → Ready (ready) → Completed
 *        └──────────────┴──────────────────────┴──→ Cancelled (or Refunded, if paid online)
 *
 * "Ready" means ready for pickup, or out for delivery. Online orders waiting
 * for payment can't be moved: there's nothing to prepare until they're paid.
 *
 * Bookings (method "booking") use the same statuses with fewer steps:
 *   New → Confirmed (processing) → Completed
 */

export type OrderStatus = "pending" | "paid" | "processing" | "ready" | "completed" | "cancelled" | "refunded";
export type PaymentStatus = "on_fulfillment" | "awaiting" | "paid";
export type Method = string | null | undefined; // "pickup" | "delivery" | "booking"

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "New",
  paid: "Paid", // legacy value, unused since payment has its own status
  processing: "Preparing",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ["processing", "cancelled"],
  paid: ["processing", "cancelled"],
  processing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  refunded: [],
};

/** Where a merchant can move an order from here. */
export function allowedTransitions(status: OrderStatus, paymentStatus: PaymentStatus, method?: Method): OrderStatus[] {
  if (paymentStatus === "awaiting") return [];
  if (method === "booking" && status === "processing") return ["completed", "cancelled"];
  return NEXT[status] ?? [];
}

export function canTransition(from: OrderStatus, to: OrderStatus, paymentStatus: PaymentStatus, method?: Method) {
  return allowedTransitions(from, paymentStatus, method).includes(to);
}

/** Cancelling an order paid online refunds it, so it ends up "refunded". */
export function cancelledStatus(paymentStatus: PaymentStatus): OrderStatus {
  return paymentStatus === "paid" ? "refunded" : "cancelled";
}

/** Status in words, for this order's delivery method. */
export function statusLabel(status: OrderStatus, method: Method) {
  if (method === "booking" && status === "processing") return "Confirmed";
  if (status === "ready") return method === "delivery" ? "Out for delivery" : "Ready for pickup";
  return ORDER_STATUS_LABELS[status];
}

/** "Delivery", "Pickup" or "Booking". */
export function methodLabel(method: Method) {
  return method === "delivery" ? "Delivery" : method === "booking" ? "Booking" : "Pickup";
}

/** When a pay-later customer pays: "on delivery", "on pickup", "at the appointment". */
export function payLaterWhen(method: Method) {
  return method === "delivery" ? "on delivery" : method === "booking" ? "at the appointment" : "on pickup";
}

/** Button text for moving an order to `to`. */
export function actionLabel(to: OrderStatus, method: Method) {
  const delivery = method === "delivery";
  if (method === "booking") {
    if (to === "processing") return "Accept booking";
    if (to === "completed") return "Mark as done";
    if (to === "cancelled") return "Cancel booking";
  }
  switch (to) {
    case "processing":
      return "Accept & start preparing";
    case "ready":
      return delivery ? "Mark out for delivery" : "Mark ready for pickup";
    case "completed":
      return delivery ? "Mark delivered" : "Mark picked up";
    case "cancelled":
      return "Cancel order";
    default:
      return ORDER_STATUS_LABELS[to];
  }
}

/** The customer's progress tracker on the receipt page. */
export function progressSteps(status: OrderStatus, method: Method) {
  const steps: { status: OrderStatus; label: string }[] = method === "booking" ? [
    { status: "pending", label: "Requested" },
    { status: "processing", label: "Confirmed" },
    { status: "completed", label: "Done" },
  ] : [
    { status: "pending", label: "Received" },
    { status: "processing", label: "Preparing" },
    { status: "ready", label: method === "delivery" ? "On its way" : "Ready for pickup" },
    { status: "completed", label: method === "delivery" ? "Delivered" : "Picked up" },
  ];
  const at = steps.findIndex((s) => s.status === (status === "paid" ? "pending" : status));
  return steps.map((s, i) => ({ ...s, done: at >= 0 && i <= at, current: i === at }));
}

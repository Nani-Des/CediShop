import { ORDER_STATUS_LABELS, type OrderStatus } from "@/db/queries/orders";

const STYLES: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  paid: "bg-sky-100 text-sky-800",
  processing: "bg-violet-100 text-violet-800",
  completed: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-slate-100 text-slate-500",
  refunded: "bg-slate-100 text-slate-500",
};

const badge = "rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`${badge} ${STYLES[status]}`}>{ORDER_STATUS_LABELS[status]}</span>;
}

type PaymentStatus = "on_fulfillment" | "awaiting" | "paid";

/** How the order is (or will be) paid. */
export function PaymentBadge({ paymentStatus, status }: { paymentStatus: PaymentStatus; status: OrderStatus }) {
  if (paymentStatus === "paid") return <span className={`${badge} bg-emerald-100 text-emerald-800`}>Paid online</span>;
  if (paymentStatus === "awaiting") {
    return status === "cancelled" ? (
      <span className={`${badge} bg-slate-100 text-slate-500`}>Not paid</span>
    ) : (
      <span className={`${badge} border border-dashed border-slate-300 text-slate-600`}>Awaiting payment</span>
    );
  }
  return <span className={`${badge} bg-slate-100 text-slate-600`}>Pay later</span>;
}

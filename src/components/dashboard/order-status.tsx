import { statusLabel, type Method, type OrderStatus, type PaymentStatus } from "@/lib/order-status";

const STYLES: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  paid: "bg-sky-100 text-sky-800",
  processing: "bg-violet-100 text-violet-800",
  ready: "bg-sky-100 text-sky-800",
  completed: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-slate-100 text-slate-500",
  refunded: "bg-slate-100 text-slate-500",
};

const badge = "rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap";

export function OrderStatusBadge({ status, method }: { status: OrderStatus; method?: Method }) {
  return <span className={`${badge} ${STYLES[status]}`}>{statusLabel(status, method)}</span>;
}

/** How the order is (or will be) paid. */
export function PaymentBadge({ paymentStatus, status }: { paymentStatus: PaymentStatus; status: OrderStatus }) {
  if (status === "refunded") return <span className={`${badge} bg-slate-100 text-slate-600`}>Refunded</span>;
  if (paymentStatus === "paid") return <span className={`${badge} bg-emerald-100 text-emerald-800`}>Paid online</span>;
  if (paymentStatus === "awaiting") {
    return status === "cancelled" ? (
      <span className={`${badge} bg-slate-100 text-slate-500`}>Not paid</span>
    ) : (
      <span className={`${badge} border border-dashed border-slate-300 text-slate-600`}>Awaiting payment</span>
    );
  }
  if (status === "completed") return <span className={`${badge} bg-emerald-50 text-emerald-700`}>Paid in person</span>;
  if (status === "cancelled") return null;
  return <span className={`${badge} bg-slate-100 text-slate-600`}>Pay later</span>;
}

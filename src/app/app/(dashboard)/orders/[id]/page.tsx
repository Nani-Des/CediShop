import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { OrderActions } from "@/components/dashboard/order-actions";
import { CheckPayment, RefundPanel } from "@/components/dashboard/refund-panel";
import { OrderStatusBadge, PaymentBadge } from "@/components/dashboard/order-status";
import { getOrder, getOrderHistory } from "@/db/orders";
import { listRefunds } from "@/db/refunds";
import { requireShop } from "@/lib/auth/dal";
import { durationLabel, formatWhen, SERVICE_LOCATIONS } from "@/lib/booking";
import { formatDateTime, formatMoney } from "@/lib/money";
import { allowedTransitions, methodLabel, payLaterWhen, statusLabel, type OrderStatus } from "@/lib/order-status";
import { estimatedPayout, paymentExpired } from "@/lib/payments";
import { toWhatsAppNumber } from "@/lib/validation";

export const metadata: Metadata = { title: "Order" };

export default function OrderPage({ params }: PageProps<"/app/orders/[id]">) {
  return (
    <div className="mx-auto max-w-4xl p-6 md:p-10">
      <Link href="/orders" className="text-sm text-slate-500 hover:underline">
        ← Orders
      </Link>
      <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <OrderDetails params={params} />
      </Suspense>
    </div>
  );
}

async function OrderDetails({ params }: Pick<PageProps<"/app/orders/[id]">, "params">) {
  const { id } = await params;
  const { shop } = await requireShop();
  if (!z.uuid().safeParse(id).success) notFound();
  // Scoped by shop.id: another shop's order id simply isn't found.
  const [order, history, refunds] = await Promise.all([getOrder(shop.id, id), getOrderHistory(shop.id, id), listRefunds(shop.id, id)]);
  if (!order) notFound();
  const allowed = allowedTransitions(order.status, order.paymentStatus, order.deliveryMethod);

  const { booking } = order;
  const noun = booking ? "booking" : "order";
  const firstName = order.customerName.split(" ")[0];
  const waText = `Hi ${firstName}, this is ${shop.name} about your ${noun} #${order.number}${booking ? ` (${formatWhen(booking.startsAt)})` : ""}.`;

  return (
    <div className="mt-2 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{booking ? "Booking" : "Order"} #{order.number}</h1>
        <PaymentBadge paymentStatus={order.paymentStatus} status={order.status} />
        <OrderStatusBadge status={order.status} method={order.deliveryMethod} />
        <span className="text-sm text-slate-500">{formatDateTime(order.createdAt)}</span>
      </div>

      {/* Always mounted, so the confirmation survives the last step (when no steps are left). */}
      <OrderActions
        orderId={order.id}
        allowed={allowed}
        method={order.deliveryMethod}
        refundLabel={order.paymentStatus === "paid" && order.totalMinor > order.refundedMinor ? formatMoney(order.totalMinor - order.refundedMinor) : null}
      />

      {order.paymentStatus === "paid" && (
        <RefundPanel
          orderId={order.id}
          refunds={refunds}
          remainingMinor={order.totalMinor - order.refundedMinor}
          canRefund={shop.role === "owner" && order.status !== "cancelled" && order.totalMinor - order.refundedMinor > (["pending", "processing", "ready"].includes(order.status) ? 1 : 0)}
          openOrder={["pending", "processing", "ready"].includes(order.status)}
        />
      )}

      {booking && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-lg font-semibold">📅 {formatWhen(booking.startsAt)}</p>
          <p className="text-sm text-slate-500">
            {durationLabel((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000)} · {SERVICE_LOCATIONS[booking.location].title}
          </p>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-[1fr_300px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="mb-4 font-semibold">{booking ? "Service" : "Items"}</h2>
          <ul className="divide-y divide-slate-100">
            {order.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-3 py-2">
                <span>
                  <span className="font-medium">{i.quantity} ×</span> {i.name}
                  <span className="block text-xs text-slate-500">{formatMoney(i.unitPriceMinor)} each</span>
                </span>
                <span className="tabular-nums">{formatMoney(i.unitPriceMinor * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Subtotal</dt>
              <dd className="tabular-nums">{formatMoney(order.subtotalMinor)}</dd>
            </div>
            {order.discountMinor > 0 && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Discount ({order.discountCode})</dt>
                <dd className="tabular-nums">−{formatMoney(order.discountMinor)}</dd>
              </div>
            )}
            {!booking && (
              <div className="flex justify-between">
                <dt className="text-slate-500">{methodLabel(order.deliveryMethod)}</dt>
                <dd className="tabular-nums">{order.deliveryFeeMinor ? formatMoney(order.deliveryFeeMinor) : "Free"}</dd>
              </div>
            )}
            <div className="flex justify-between pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatMoney(order.totalMinor)}</dd>
            </div>
          </dl>
          {order.paymentStatus === "paid" ? (
            <div className="mt-4 space-y-1 rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
              <p className="font-medium">✓ Paid online{order.paidAt ? ` · ${formatDateTime(order.paidAt)}` : ""}</p>
              <dl className="space-y-0.5 text-emerald-800">
                <div className="flex justify-between">
                  <dt>CediShop fee</dt>
                  <dd className="tabular-nums">−{formatMoney(order.platformFeeMinor)}</dd>
                </div>
                {order.refundedMinor > 0 && (
                  <div className="flex justify-between">
                    <dt>Refunded to the customer</dt>
                    <dd className="tabular-nums">−{formatMoney(order.refundedMinor)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt>You receive (about, after Paystack&apos;s fee)</dt>
                  <dd className="tabular-nums">{formatMoney(Math.max(estimatedPayout(order.totalMinor, order.platformFeeMinor) - order.refundedMinor, 0))}</dd>
                </div>
              </dl>
              {order.paymentRef && <p className="break-all pt-1 text-xs text-emerald-700">Paystack reference: {order.paymentRef}</p>}
            </div>
          ) : order.paymentStatus === "awaiting" ? (
            <div className="mt-4 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
              {order.status === "cancelled" || paymentExpired(order.createdAt)
                ? `⌛ The customer didn't finish paying, so this ${noun} was cancelled and its ${booking ? "time is free again" : "stock released"}.`
                : `💳 Waiting for the customer to finish paying online. ${booking ? "Nothing to do yet" : "Don't prepare it yet"} — it moves to New once paid.`}
              {order.paymentRef && <CheckPayment orderId={order.id} />}
            </div>
          ) : (
            <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {order.totalMinor === 0
                ? "Nothing to pay: the discount covered it all."
                : order.status === "completed"
                  ? `💵 Customer paid you ${payLaterWhen(order.deliveryMethod)}.`
                  : `💵 Customer pays you ${payLaterWhen(order.deliveryMethod)} (cash or Mobile Money).`}
              {/* They started paying online from the receipt: ask Paystack if it went through. */}
              {order.paymentRef && !["completed", "cancelled", "refunded"].includes(order.status) && <CheckPayment orderId={order.id} />}
            </div>
          )}
        </section>

        <aside className="space-y-6">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm">
            <h2 className="font-semibold">Customer</h2>
            <p className="font-medium">{order.customerName}</p>
            <p>
              <a href={`tel:${order.customerPhone}`} className="text-emerald-700 hover:underline">
                {order.customerPhone}
              </a>
            </p>
            {order.customerEmail && <p className="break-all text-slate-600">{order.customerEmail}</p>}
            <a
              href={`https://wa.me/${toWhatsAppNumber(order.customerPhone)}?text=${encodeURIComponent(waText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#25D366] font-medium text-white hover:opacity-90"
            >
              WhatsApp customer
            </a>
          </section>
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-6 text-sm">
            <h2 className="font-semibold">{booking ? "Where" : methodLabel(order.deliveryMethod)}</h2>
            {order.deliveryAddress ? (
              <p className="whitespace-pre-line">{order.deliveryAddress}</p>
            ) : (
              <p className="text-slate-500">
                {!booking ? "Customer will collect." : booking.location === "online" ? "Online — send the customer the link." : "Customer comes to you."}
              </p>
            )}
            {order.notes && (
              <>
                <h3 className="pt-2 font-semibold">Note from customer</h3>
                <p className="whitespace-pre-line text-slate-700">{order.notes}</p>
              </>
            )}
          </section>
        </aside>
      </div>
      <History history={history} method={order.deliveryMethod} />
    </div>
  );
}

const EVENT_TEXT: Record<string, string> = {
  paid: "Paid online",
  refund: "Refund requested",
  refund_done: "Refund completed",
  refund_failed: "Refund failed",
  paid_twice: "Customer paid twice",
};
const TEMPLATE_TEXT: Record<string, string> = {
  merchant_new_order: "New-order alert to you",
  customer_received: "Order confirmation to customer",
  customer_processing: "“Confirmed” to customer",
  customer_reminder: "Reminder to customer",
  customer_ready: "“Ready” to customer",
  customer_cancelled: "Cancellation to customer",
  customer_refunded: "Cancellation & refund to customer",
  customer_refund: "Refund to customer",
  merchant_paid_online: "“Paid online” alert to you",
};

function History({ history, method }: { history: Awaited<ReturnType<typeof getOrderHistory>>; method: string | null }) {
  const rows = [
    ...history.events.map((e) => ({
      id: e.id,
      at: e.createdAt,
      text: e.type === "status" && e.status ? statusLabel(e.status as OrderStatus, method) : (e.type === "placed" ? (method === "booking" ? "Booking requested" : "Order placed") : (EVENT_TEXT[e.type] ?? e.type)),
      detail: [e.actor ?? e.actorEmail, e.note].filter(Boolean).join(" · "),
      tone: "event" as const,
    })),
    ...history.notifications.map((n) => ({
      id: n.id,
      at: n.createdAt,
      text: `${n.channel === "sms" ? "SMS" : "Email"}: ${TEMPLATE_TEXT[n.template] ?? n.template}`,
      detail:
        n.status === "sent" ? `Sent to ${n.recipient}` : n.status === "skipped" ? `Not sent — ${n.error ?? "skipped"}` : `Failed — ${n.error ?? "unknown error"}${n.nextAttemptAt ? ". We'll try again soon." : ""}`,
      tone: n.status === "sent" ? ("sent" as const) : n.status === "failed" ? ("failed" as const) : ("skipped" as const),
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  if (!rows.length) return null;
  const dot = { event: "bg-slate-400", sent: "bg-emerald-500", failed: "bg-red-500", skipped: "bg-slate-300" };
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="mb-4 font-semibold">History</h2>
      <ol className="space-y-3 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex gap-3">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot[r.tone]}`} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className={r.tone === "event" ? "font-medium" : ""}>{r.text}</span>
              {r.detail && <span className={`block text-xs ${r.tone === "failed" ? "text-red-600" : "text-slate-500"}`}>{r.detail}</span>}
            </span>
            <time className="shrink-0 text-xs text-slate-400">{formatDateTime(r.at)}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { OrderStatusBadge, PaymentBadge } from "@/components/dashboard/order-status";
import { getOrder } from "@/db/orders";
import { requireShop } from "@/lib/auth/dal";
import { formatDateTime, formatMoney } from "@/lib/money";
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
  const order = await getOrder(shop.id, id);
  if (!order) notFound();

  const delivery = order.deliveryMethod === "delivery";
  const firstName = order.customerName.split(" ")[0];
  const waText = `Hi ${firstName}, this is ${shop.name} about your order #${order.number}.`;

  return (
    <div className="mt-2 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Order #{order.number}</h1>
        <PaymentBadge paymentStatus={order.paymentStatus} status={order.status} />
        <OrderStatusBadge status={order.status} />
        <span className="text-sm text-slate-500">{formatDateTime(order.createdAt)}</span>
      </div>

      <div className="grid gap-6 md:grid-cols-[1fr_300px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="mb-4 font-semibold">Items</h2>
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
            <div className="flex justify-between">
              <dt className="text-slate-500">{delivery ? "Delivery" : "Pickup"}</dt>
              <dd className="tabular-nums">{order.deliveryFeeMinor ? formatMoney(order.deliveryFeeMinor) : "Free"}</dd>
            </div>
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
                <div className="flex justify-between">
                  <dt>You receive (about, after Paystack&apos;s fee)</dt>
                  <dd className="tabular-nums">{formatMoney(estimatedPayout(order.totalMinor, order.platformFeeMinor))}</dd>
                </div>
              </dl>
              {order.paymentRef && <p className="break-all pt-1 text-xs text-emerald-700">Paystack reference: {order.paymentRef}</p>}
            </div>
          ) : order.paymentStatus === "awaiting" ? (
            <p className="mt-4 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
              {order.status === "cancelled" || paymentExpired(order.createdAt)
                ? "⌛ The customer didn't finish paying, so this order was cancelled and its stock released."
                : "💳 Waiting for the customer to finish paying online. Don't prepare it yet — it moves to New once paid."}
            </p>
          ) : (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              💵 Customer pays you on {delivery ? "delivery" : "pickup"} (cash or Mobile Money).
            </p>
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
            <h2 className="font-semibold">{delivery ? "Delivery" : "Pickup"}</h2>
            {delivery ? <p className="whitespace-pre-line">{order.deliveryAddress}</p> : <p className="text-slate-500">Customer will collect.</p>}
            {order.notes && (
              <>
                <h3 className="pt-2 font-semibold">Note from customer</h3>
                <p className="whitespace-pre-line text-slate-700">{order.notes}</p>
              </>
            )}
          </section>
        </aside>
      </div>
      <p className="text-sm text-slate-500">Updating order status (preparing, completed…) and SMS alerts are coming soon.</p>
    </div>
  );
}

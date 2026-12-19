import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrderStatusBadge, PaymentBadge } from "@/components/dashboard/order-status";
import { countOrders, isOrderFilter, listOrders, ORDER_STATUS_LABELS, type OrderFilter } from "@/db/queries/orders";
import { requireShop } from "@/lib/auth/dal";
import { formatDateTime, formatMoney } from "@/lib/money";
import { methodLabel } from "@/lib/order-status";
import { shopBaseUrl } from "@/lib/platform";

export const metadata: Metadata = { title: "Orders" };

const FILTERS: (OrderFilter | "all")[] = ["all", "pending", "awaiting", "processing", "ready", "completed", "cancelled"];
const filterLabel = (f: OrderFilter | "all") => (f === "all" ? "All" : f === "awaiting" ? "Awaiting payment" : ORDER_STATUS_LABELS[f]);

export default function OrdersPage({ searchParams }: PageProps<"/app/orders">) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <div>
        <h1 className="text-2xl font-bold">Orders</h1>
        <p className="text-slate-500">Orders and bookings customers made on your shop.</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <OrderList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrderList({ searchParams }: Pick<PageProps<"/app/orders">, "searchParams">) {
  const { shop } = await requireShop();
  const { status: raw } = await searchParams;
  const status = isOrderFilter(raw) ? raw : undefined;
  const [rows, counts] = await Promise.all([listOrders(shop.id, { filter: status }), countOrders(shop.id)]);
  const total = counts.all;

  if (total === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-12 text-center">
        <p className="text-4xl">🧾</p>
        <h2 className="mt-3 text-lg font-semibold">No orders yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-slate-500">When customers check out on your shop, their orders appear here.</p>
        <a
          href={shopBaseUrl(shop)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-5 font-medium hover:bg-slate-50"
        >
          Open my shop ↗
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Filter orders">
        {FILTERS.map((f) => {
          const active = (f === "all" && !status) || f === status;
          const n = counts[f] ?? 0;
          // Only show "Awaiting payment" when there's something in it.
          if (f === "awaiting" && !n && status !== "awaiting") return null;
          return (
            <Link
              key={f}
              href={f === "all" ? "/orders" : `/orders?status=${f}`}
              aria-current={active ? "page" : undefined}
              className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium ${
                active ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {filterLabel(f)} <span className="text-xs text-slate-400">{n}</span>
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">No orders here.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {rows.map((o) => (
            <li key={o.id}>
              <Link href={`/orders/${o.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-slate-50">
                <span className="w-16 font-mono font-semibold">#{o.number}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.customerName}</span>
                  <span className="block text-sm text-slate-500">
                    {o.itemCount} item{o.itemCount === 1 ? "" : "s"} · {methodLabel(o.deliveryMethod)} ·{" "}
                    {formatDateTime(o.createdAt)}
                  </span>
                </span>
                <span className="font-medium tabular-nums">{formatMoney(o.totalMinor)}</span>
                <PaymentBadge paymentStatus={o.paymentStatus} status={o.status} />
                <OrderStatusBadge status={o.status} method={o.deliveryMethod} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

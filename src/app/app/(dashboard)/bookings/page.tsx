import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrderStatusBadge, PaymentBadge } from "@/components/dashboard/order-status";
import { listBookings } from "@/db/bookings";
import { requireShop } from "@/lib/auth/dal";
import { dateKey, formatDay, formatTime } from "@/lib/booking";

export const metadata: Metadata = { title: "Bookings" };

const PLACE: Record<string, string> = { shop: "At your shop", customer: "At the customer's place", online: "Online" };

export default function BookingsPage({ searchParams }: PageProps<"/app/bookings">) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Bookings</h1>
          <p className="text-slate-500">Your appointments, day by day.</p>
        </div>
        <Link href="/settings#bookings" className="text-sm font-medium text-emerald-700 hover:underline">
          Opening hours & days off →
        </Link>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <Agenda searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Agenda({ searchParams }: Pick<PageProps<"/app/bookings">, "searchParams">) {
  const { shop } = await requireShop();
  const view = (await searchParams).view === "past" ? "past" : "upcoming";
  const rows = await listBookings(shop.id, view);
  const today = dateKey(new Date());

  const days = new Map<string, typeof rows>();
  for (const b of rows) {
    const key = dateKey(b.startsAt);
    days.set(key, [...(days.get(key) ?? []), b]);
  }

  return (
    <div className="space-y-6">
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Filter bookings">
        {(["upcoming", "past"] as const).map((v) => (
          <Link
            key={v}
            href={v === "past" ? "/bookings?view=past" : "/bookings"}
            aria-current={v === view ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              v === view ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {v === "past" ? "Past" : "Upcoming"}
          </Link>
        ))}
      </nav>

      {rows.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-4xl">📅</p>
          <h2 className="mt-3 text-lg font-semibold">{view === "past" ? "No past bookings" : "No upcoming bookings"}</h2>
          {view === "upcoming" && (
            <p className="mx-auto mt-1 max-w-sm text-slate-500">
              Add a service under Products and customers can book a time on your shop.
            </p>
          )}
        </div>
      )}

      {[...days].map(([date, list]) => (
        <section key={date} aria-label={formatDay(date)}>
          <h2 className="mb-2 font-semibold">
            {formatDay(date)}
            {date === today && <span className="ml-2 text-sm font-normal text-emerald-700">Today</span>}
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {list.map((b) => (
              <li key={b.orderId}>
                <Link href={`/orders/${b.orderId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-slate-50">
                  <span className="w-28 font-semibold tabular-nums">
                    {formatTime(b.startsAt)} – {formatTime(b.endsAt)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{b.service}</span>
                    <span className="block truncate text-sm text-slate-500">
                      {b.customerName} · {b.customerPhone} · {(b.location === "customer" && b.address) || PLACE[b.location]}
                    </span>
                  </span>
                  <PaymentBadge paymentStatus={b.paymentStatus} status={b.status} />
                  <OrderStatusBadge status={b.status} method="booking" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

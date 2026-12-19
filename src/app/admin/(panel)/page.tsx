import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DAYS, getPlatformStats, listShops } from "@/db/admin";
import { requireAdmin } from "@/lib/auth/dal";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/plans";

export const metadata: Metadata = { title: "Overview" };

export default function AdminOverview() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await requireAdmin();
  const [{ shops, sales, plans }, newest] = await Promise.all([getPlatformStats(), listShops({ q: "", filter: "all", page: 1 })]);

  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-2xl font-bold">Overview</h1>
        <Figures
          items={[
            { label: "Shops", value: shops.total },
            { label: `New in ${DAYS} days`, value: shops.fresh },
            { label: "On Pro", value: shops.pro },
            { label: "Suspended", value: shops.suspended },
          ]}
        />
      </section>

      <section>
        <h2 className="text-lg font-semibold">Last {DAYS} days, all shops</h2>
        <p className="text-sm text-slate-500">Without cancelled, refunded and unpaid online orders.</p>
        <Figures
          items={[
            { label: "Orders and bookings", value: sales.orders },
            { label: "Their value", value: formatMoney(sales.valueMinor) },
            { label: "Paid online", value: formatMoney(sales.onlineMinor) },
            { label: "Commission earned", value: formatMoney(sales.commissionMinor) },
            { label: "Pro plans sold", value: formatMoney(plans.valueMinor) },
          ]}
        />
      </section>

      <section>
        <h2 className="text-lg font-semibold">Newest shops</h2>
        <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white text-sm">
          {newest.shops.slice(0, 5).map((s) => (
            <li key={s.id}>
              <Link href={`/shops/${s.id}`} className="flex justify-between gap-4 p-4 hover:bg-slate-50">
                <span className="truncate font-medium">{s.name}</span>
                <span className="shrink-0 text-slate-500">{formatDate(s.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/shops" className="mt-4 inline-block text-sm font-medium text-emerald-700 hover:underline">
          All shops
        </Link>
      </section>
    </div>
  );
}

function Figures({ items }: { items: { label: string; value: string | number }[] }) {
  return (
    <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-5 rounded-2xl border border-slate-200 bg-white p-6">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-sm text-slate-500">{i.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

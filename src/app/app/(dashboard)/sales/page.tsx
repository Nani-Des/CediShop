import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SalesChart } from "@/components/dashboard/sales-chart";
import { getSales } from "@/db/sales";
import { isSalesRange, percentChange, SALES_RANGES, type SalesRange } from "@/lib/analytics";
import { requireShop } from "@/lib/auth/dal";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Sales" };

export default function SalesPage({ searchParams }: PageProps<"/app/sales">) {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6 md:p-10">
      <div>
        <h1 className="text-2xl font-bold">Sales</h1>
        <p className="text-slate-500">Orders and bookings, including delivery fees. Cancelled, refunded and unpaid online orders are left out.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <Sales searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sales({ searchParams }: Pick<PageProps<"/app/sales">, "searchParams">) {
  const { shop } = await requireShop();
  if (shop.role !== "owner") return <p className="text-slate-500">Only the shop owner can see sales.</p>;
  const pro = shop.plan === "pro";
  const { period } = await searchParams;
  const range: SalesRange = pro && isSalesRange(period) ? period : "7d";
  const sales = await getSales(shop.id, range, pro);
  const { label } = SALES_RANGES[range];
  const average = sales.orders ? Math.round(sales.valueMinor / sales.orders) : 0;

  return (
    <>
      {pro ? (
        <nav aria-label="Period" className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {(Object.keys(SALES_RANGES) as SalesRange[]).map((r) => (
            <Link
              key={r}
              href={r === "7d" ? "/sales" : `/sales?period=${r}`}
              aria-current={r === range ? "page" : undefined}
              className={`-mb-px shrink-0 border-b-2 px-2.5 py-2 sm:px-4 text-sm font-medium ${
                r === range ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {SALES_RANGES[r].label}
            </Link>
          ))}
        </nav>
      ) : (
        <p className="text-sm text-slate-600">
          You&apos;re seeing the last 7 days. Pro shows up to 12 months, your best sellers and your top customers.{" "}
          <Link href="/plan" className="font-medium text-emerald-700 hover:underline">
            See Pro
          </Link>
        </p>
      )}

      <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
        <dl className="flex flex-wrap gap-x-10 gap-y-5">
          <Figure label="Sales" value={formatMoney(sales.valueMinor)} change={percentChange(sales.valueMinor, sales.before.valueMinor)} period={label} />
          <Figure label="Orders" value={String(sales.orders)} change={percentChange(sales.orders, sales.before.n)} period={label} />
          <Figure label="Average order" value={formatMoney(average)} />
          {sales.discountMinor > 0 && <Figure label="Discounts given" value={formatMoney(sales.discountMinor)} />}
        </dl>
        {sales.orders > 0 ? (
          <SalesChart columns={sales.columns} title={`Sales, last ${label}`} />
        ) : (
          <p className="py-10 text-center text-slate-500">No sales in the last {label}.</p>
        )}
      </section>

      {pro && sales.orders > 0 && (
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Ranking
            title="Best sellers"
            note="Item prices, before any discount."
            rows={sales.bestSellers.map((p) => ({ name: p.name, detail: `${p.quantity} sold`, valueMinor: p.valueMinor }))}
          />
          <Ranking
            title="Top customers"
            rows={sales.topCustomers.map((c) => ({ name: c.name, detail: `${c.phone}, ${c.n} order${c.n === 1 ? "" : "s"}`, valueMinor: c.valueMinor }))}
          />
        </div>
      )}
    </>
  );
}

function Figure({ label, value, change, period }: { label: string; value: string; change?: number | null; period?: string }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      {change != null && (
        <dd className="text-sm text-slate-600">
          {change === 0 ? "Same as" : `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than`} the {period} before
        </dd>
      )}
    </div>
  );
}

function Ranking({ title, note, rows }: { title: string; note?: string; rows: { name: string; detail: string; valueMinor: number }[] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="text-sm text-slate-500">{note}</p>}
      <ol className="mt-3 divide-y divide-slate-100 text-sm">
        {rows.map((r, i) => (
          <li key={i} className="flex items-baseline justify-between gap-4 py-2.5">
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.name}</span>
              <span className="block text-slate-500">{r.detail}</span>
            </span>
            <span className="shrink-0 tabular-nums">{formatMoney(r.valueMinor)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

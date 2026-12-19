import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { PlanBadge, SuspendedBadge } from "@/components/admin/badges";
import { listShops, SHOP_FILTERS, type ShopFilter } from "@/db/admin";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDate } from "@/lib/plans";

export const metadata: Metadata = { title: "Shops" };

const LABELS: Record<ShopFilter, string> = { all: "All", pro: "Pro", free: "Free", suspended: "Suspended" };

export default function AdminShops({ searchParams }: PageProps<"/admin/shops">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
      <ShopList searchParams={searchParams} />
    </Suspense>
  );
}

async function ShopList({ searchParams }: Pick<PageProps<"/admin/shops">, "searchParams">) {
  await requireAdmin();
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const filter = SHOP_FILTERS.find((f) => f === params.show) ?? "all";
  const page = Math.min(Math.max(Number.parseInt(String(params.page)) || 1, 1), 10_000);
  const { shops, hasMore } = await listShops({ q, filter, page });

  const link = (next: { show?: ShopFilter; page?: number }) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    const show = next.show ?? filter;
    if (show !== "all") query.set("show", show);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `/shops${query.size ? `?${query}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Shops</h1>

      {/* key: show the search that is in the address after going back */}
      <Form key={q} action="/shops" className="flex max-w-xl gap-3">
        {filter !== "all" && <input type="hidden" name="show" value={filter} />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          aria-label="Search shops"
          placeholder="Name, address, owner's email or phone"
          className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-emerald-500"
        />
        <button className="h-11 rounded-lg border border-slate-300 bg-white px-5 font-medium hover:bg-slate-50">Search</button>
      </Form>

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Filter shops">
        {SHOP_FILTERS.map((f) => (
          <Link
            key={f}
            href={link({ show: f })}
            aria-current={f === filter ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium ${
              f === filter ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {LABELS[f]}
          </Link>
        ))}
      </nav>

      {shops.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">No shops found.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {shops.map((s) => (
            <li key={s.id}>
              <Link href={`/shops/${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-slate-50">
                <span className="min-w-0 flex-1 basis-52">
                  <span className="block truncate font-medium">{s.name}</span>
                  <span className="block truncate text-sm text-slate-500">
                    {s.slug} · {s.ownerEmail ?? "no owner"}
                  </span>
                </span>
                <span className="text-sm text-slate-500">
                  {s.orderCount} order{s.orderCount === 1 ? "" : "s"}
                </span>
                <span className="text-sm text-slate-500">{formatDate(s.createdAt)}</span>
                <PlanBadge plan={s.plan} />
                {s.status === "suspended" && <SuspendedBadge />}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {(page > 1 || hasMore) && (
        <p className="flex gap-6 text-sm font-medium text-emerald-700">
          {page > 1 && <Link href={link({ page: page - 1 })}>← Newer</Link>}
          {hasMore && <Link href={link({ page: page + 1 })}>Older →</Link>}
        </p>
      )}
    </div>
  );
}

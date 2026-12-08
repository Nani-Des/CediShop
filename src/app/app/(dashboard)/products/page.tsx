import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { setProductVisibility } from "@/app/app/catalog-actions";
import { CatalogTabs } from "@/components/dashboard/catalog-tabs";
import { listCategoriesWithCounts, listProducts, type ProductRow } from "@/db/queries/catalog";
import { requireShop } from "@/lib/auth/dal";
import { imageUrl } from "@/lib/images";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage({ searchParams }: PageProps<"/app/products">) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Products</h1>
          <p className="text-slate-500">Everything customers can buy or book from your shop.</p>
        </div>
        <Link
          href="/products/new"
          className="inline-flex h-11 items-center rounded-lg bg-emerald-600 px-5 font-medium text-white hover:bg-emerald-700"
        >
          + Add product
        </Link>
      </div>
      <CatalogTabs active="products" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <ProductList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ProductList({ searchParams }: Pick<PageProps<"/app/products">, "searchParams">) {
  const { shop } = await requireShop();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const cats = await listCategoriesWithCounts(shop.id);
  const category = typeof sp.category === "string" && cats.some((c) => c.id === sp.category) ? sp.category : "";
  const rows = await listProducts(shop.id, { q, categoryId: category || undefined });
  const filtered = Boolean(q || category);

  return (
    <div className="space-y-4">
      {typeof sp.saved === "string" && <Flash>“{sp.saved}” saved — it&apos;s on your shop.</Flash>}
      {sp.deleted && <Flash>Product deleted.</Flash>}

      {(rows.length > 0 || filtered) && (
        <form className="flex flex-wrap gap-2" role="search">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search products…"
            aria-label="Search products"
            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-emerald-500"
          />
          {cats.length > 0 && (
            <select
              name="category"
              defaultValue={category}
              aria-label="Filter by category"
              className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="">All categories</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50">Filter</button>
          {filtered && (
            <Link href="/products" className="grid h-10 place-items-center px-2 text-sm text-slate-500 hover:underline">
              Clear
            </Link>
          )}
        </form>
      )}

      {rows.length === 0 ? (
        filtered ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">No products match.</p>
        ) : (
          <EmptyState />
        )
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {rows.map((p) => (
            <ProductListItem key={p.id} product={p} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ProductListItem({ product: p }: { product: ProductRow }) {
  return (
    <li className="flex items-center gap-4 p-4">
      <Link href={`/products/${p.id}`} className="shrink-0">
        {p.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl(p.images[0], 128)} alt="" className="h-16 w-16 rounded-xl object-cover" />
        ) : (
          <span className="grid h-16 w-16 place-items-center rounded-xl bg-slate-100 text-xl font-bold text-slate-400">
            {p.name.slice(0, 1)}
          </span>
        )}
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/products/${p.id}`} className="font-medium hover:text-emerald-700">
          {p.name}
        </Link>
        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-500">
          <span className="font-medium text-slate-800">{formatMoney(p.priceMinor)}</span>
          {p.categoryName && <span>{p.categoryName}</span>}
          <StockLabel stock={p.stock} type={p.type} />
          {p.isFeatured && <span className="text-amber-600">★ Featured</span>}
        </p>
      </div>
      <form action={setProductVisibility}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="isActive" value={String(!p.isActive)} />
        <button
          title={p.isActive ? "Visible on your shop — click to hide" : "Hidden from your shop — click to show"}
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            p.isActive ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-100 text-slate-500 hover:bg-slate-200"
          }`}
        >
          {p.isActive ? "Visible" : "Hidden"}
        </button>
      </form>
    </li>
  );
}

function StockLabel({ stock, type }: { stock: number | null; type: "good" | "service" }) {
  if (type === "service") return <span>Service</span>;
  if (stock === null) return null;
  if (stock === 0) return <span className="font-medium text-red-600">Sold out</span>;
  return <span className={stock <= 5 ? "text-amber-600" : undefined}>{stock} in stock</span>;
}

function EmptyState() {
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-12 text-center">
      <p className="text-4xl">📦</p>
      <h2 className="mt-3 text-lg font-semibold">Add your first product</h2>
      <p className="mx-auto mt-1 max-w-sm text-slate-500">
        Snap a photo, set a price, and it appears on your shop instantly.
      </p>
      <Link
        href="/products/new"
        className="mt-6 inline-flex h-11 items-center rounded-lg bg-emerald-600 px-5 font-medium text-white hover:bg-emerald-700"
      >
        + Add product
      </Link>
    </div>
  );
}

function Flash({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      {children}
    </div>
  );
}

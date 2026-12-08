import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductGrid, sectionHeading } from "@/components/store/product";
import { getShop, searchProducts } from "@/db/queries/storefront";

export const metadata: Metadata = {
  title: "Search",
  // Search result pages are thin, duplicate content: keep them out of search engines.
  robots: { index: false, follow: true },
};

export default function SearchPage({ params, searchParams }: PageProps<"/s/[site]/search">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-6xl animate-pulse px-4 py-10" />}>
      <SearchResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SearchResults({ params, searchParams }: Pick<PageProps<"/s/[site]/search">, "params" | "searchParams">) {
  const { site } = await params;
  const { q: raw } = await searchParams;
  const shop = await getShop(site);
  if (!shop) notFound();

  const q = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  // Scoped by shop.id: shoppers only ever search this shop.
  const results = q.length >= 2 ? await searchProducts(shop.id, q) : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className={sectionHeading}>{q ? <>Results for “{q}”</> : "Search"}</h1>
      {q.length < 2 ? (
        <p className="text-store-muted">Type at least 2 letters in the search box above.</p>
      ) : (
        <>
          <p className="-mt-4 mb-8 text-sm text-store-muted">
            {results.length} {results.length === 1 ? "product" : "products"} found
          </p>
          <ProductGrid products={results} empty="Nothing matches that. Try another word, or browse everything below." />
          {results.length === 0 && (
            <Link href="/#products" className="mt-4 inline-block font-medium text-store-primary hover:underline">
              Browse all products →
            </Link>
          )}
        </>
      )}
    </div>
  );
}

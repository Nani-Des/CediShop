import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { deleteProduct } from "@/app/app/catalog-actions";
import { ProductForm } from "@/components/dashboard/product-form";
import { getProductForEdit, listCategoriesWithCounts } from "@/db/queries/catalog";
import { requireShop } from "@/lib/auth/dal";
import { DEFAULT_DURATION } from "@/lib/booking";
import { shopBaseUrl } from "@/lib/platform";
import { toCedisInput } from "@/lib/money";

export const metadata: Metadata = { title: "Edit product" };

export default function EditProductPage({ params }: PageProps<"/app/products/[id]">) {
  return (
    <div className="mx-auto max-w-5xl p-6 md:p-10">
      <Link href="/products" className="text-sm text-slate-500 hover:underline">
        ← Products
      </Link>
      <Suspense fallback={<div className="mt-14 h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <EditProduct params={params} />
      </Suspense>
    </div>
  );
}

async function EditProduct({ params }: Pick<PageProps<"/app/products/[id]">, "params">) {
  const { id } = await params;
  const { shop } = await requireShop();
  if (!z.uuid().safeParse(id).success) notFound();
  // Scoped by shop.id: another shop's product id simply isn't found.
  const product = await getProductForEdit(shop.id, id);
  if (!product) notFound();
  const cats = await listCategoriesWithCounts(shop.id);

  return (
    <>
      <div className="mb-6 mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Edit product</h1>
        {product.isActive && (
          <a
            href={`${shopBaseUrl(shop)}/p/${product.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-medium text-emerald-700 hover:underline"
          >
            View on my shop ↗
          </a>
        )}
      </div>
      <ProductForm
        key={product.id}
        categories={cats}
        initial={{
          id: product.id,
          name: product.name,
          description: product.description ?? "",
          type: product.type,
          price: toCedisInput(product.priceMinor),
          compareAtPrice: toCedisInput(product.compareAtPriceMinor),
          trackStock: product.stock !== null,
          stock: product.stock?.toString() ?? "",
          durationMinutes: product.durationMinutes ?? DEFAULT_DURATION,
          serviceLocation: product.serviceLocation ?? "shop",
          categoryId: product.categoryId ?? "",
          images: product.images,
          isActive: product.isActive,
          isFeatured: product.isFeatured,
        }}
      />
      <form action={deleteProduct} className="mt-10 border-t border-slate-200 pt-6">
        <input type="hidden" name="id" value={product.id} />
        <DeleteButton name={product.name} />
      </form>
    </>
  );
}

function DeleteButton({ name }: { name: string }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm font-medium text-red-600 hover:underline">Delete this product…</summary>
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
        <span className="text-red-800">Delete “{name}” for good? Tip: you can hide it instead.</span>
        <button className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700">Yes, delete</button>
      </div>
    </details>
  );
}

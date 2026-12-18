import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductForm } from "@/components/dashboard/product-form";
import { listCategoriesWithCounts } from "@/db/queries/catalog";
import { requireShop } from "@/lib/auth/dal";
import { DEFAULT_DURATION } from "@/lib/booking";

export const metadata: Metadata = { title: "Add product" };

export default function NewProductPage() {
  return (
    <div className="mx-auto max-w-5xl p-6 md:p-10">
      <Link href="/products" className="text-sm text-slate-500 hover:underline">
        ← Products
      </Link>
      <h1 className="mb-6 mt-2 text-2xl font-bold">Add a product</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <NewProduct />
      </Suspense>
    </div>
  );
}

async function NewProduct() {
  const { shop } = await requireShop();
  const cats = await listCategoriesWithCounts(shop.id);
  return (
    <ProductForm
      key={shop.id}
      categories={cats}
      initial={{
        name: "",
        description: "",
        type: shop.category === "services" ? "service" : "good",
        price: "",
        compareAtPrice: "",
        trackStock: false,
        stock: "",
        durationMinutes: DEFAULT_DURATION,
        serviceLocation: "shop",
        categoryId: "",
        images: [],
        isActive: true,
        isFeatured: false,
      }}
    />
  );
}

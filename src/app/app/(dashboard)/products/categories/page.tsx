import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogTabs } from "@/components/dashboard/catalog-tabs";
import { CategoryManager } from "@/components/dashboard/category-manager";
import { listCategoriesWithCounts } from "@/db/queries/catalog";
import { requireShop } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Categories" };

export default function CategoriesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <div>
        <h1 className="text-2xl font-bold">Products</h1>
        <p className="text-slate-500">Group products so customers find things faster — e.g. “Cakes”, “Pastries”, “Drinks”.</p>
      </div>
      <CatalogTabs active="categories" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <Categories />
      </Suspense>
    </div>
  );
}

async function Categories() {
  const { shop } = await requireShop();
  const cats = await listCategoriesWithCounts(shop.id);
  return <CategoryManager key={shop.id} categories={cats} />;
}

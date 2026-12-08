import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CategoryChips } from "@/components/store/sections";
import { ProductGrid, sectionHeading } from "@/components/store/product";
import { getCategories, getProducts, getShop } from "@/db/queries/storefront";
import { imageUrl } from "@/lib/images";

export async function generateMetadata({ params }: PageProps<"/s/[site]/c/[slug]">): Promise<Metadata> {
  const { site, slug } = await params;
  const shop = await getShop(site);
  const category = shop ? (await getCategories(shop.id)).find((c) => c.slug === slug) : null;
  if (!shop || !category) return { title: "Category not found" };
  const description = `${category.name} from ${shop.name} — ${category.productCount} item${category.productCount === 1 ? "" : "s"}.`;
  return {
    title: category.name,
    description,
    alternates: { canonical: `/c/${category.slug}` },
    openGraph: {
      type: "website",
      siteName: shop.name,
      locale: "en_GH",
      title: `${category.name} · ${shop.name}`,
      description,
      url: `/c/${category.slug}`,
      images: category.coverUrl ? [imageUrl(category.coverUrl, 1200, "fit")] : undefined,
    },
  };
}

export default function CategoryPage({ params }: PageProps<"/s/[site]/c/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-6xl animate-pulse px-4 py-10" />}>
      <Category params={params} />
    </Suspense>
  );
}

async function Category({ params }: Pick<PageProps<"/s/[site]/c/[slug]">, "params">) {
  const { site, slug } = await params;
  const shop = await getShop(site);
  if (!shop) notFound();
  // Only this shop's categories (and only ones with visible products) can match.
  const cats = await getCategories(shop.id);
  const category = cats.find((c) => c.slug === slug);
  if (!category) notFound();
  const items = await getProducts(shop.id, { categoryId: category.id });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className={sectionHeading}>{category.name}</h1>
      <CategoryChips categories={cats} active={category.slug} />
      <ProductGrid products={items} />
    </div>
  );
}

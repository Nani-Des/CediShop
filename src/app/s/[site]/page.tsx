import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getProducts, getShop, type Shop } from "@/db/queries/storefront";
import { ProductGrid } from "@/components/store/product";
import type { ThemeSection } from "@/lib/theme";

export default function StoreHomePage({ params }: PageProps<"/s/[site]">) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <StoreHome params={params} />
    </Suspense>
  );
}

async function StoreHome({ params }: Pick<PageProps<"/s/[site]">, "params">) {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) notFound();

  // The shop's theme decides which sections appear, and in what order.
  return (
    <>
      {shop.theme.sections.map((section, i) => (
        <Section key={i} shop={shop} section={section} />
      ))}
    </>
  );
}

async function Section({ shop, section }: { shop: Shop; section: ThemeSection }) {
  switch (section.type) {
    case "hero":
      return (
        <section className="relative overflow-hidden bg-store-surface">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
            <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-6xl">
              {section.heading ?? shop.name}
            </h1>
            <p className="mt-4 max-w-xl text-lg text-store-muted">{section.subheading ?? shop.tagline}</p>
            <a
              href="#products"
              className="mt-8 inline-flex h-12 items-center rounded-full bg-store-primary px-8 font-medium text-store-primary-fg hover:opacity-90"
            >
              {section.ctaLabel ?? "Shop now"}
            </a>
          </div>
        </section>
      );

    case "featured": {
      const featured = await getProducts(shop.id, { featuredOnly: true });
      if (featured.length === 0) return null;
      return (
        <section className="mx-auto max-w-6xl px-4 pt-16">
          <h2 className="mb-6 text-2xl font-semibold tracking-tight">{section.heading ?? "Featured"}</h2>
          <ProductGrid products={featured} />
        </section>
      );
    }

    case "all-products": {
      const all = await getProducts(shop.id);
      return (
        <section id="products" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16">
          <h2 className="mb-6 text-2xl font-semibold tracking-tight">{section.heading ?? "All products"}</h2>
          <ProductGrid products={all} />
        </section>
      );
    }

    case "about":
      if (!shop.description) return null;
      return (
        <section id="about" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-20">
          <div className="rounded-3xl bg-store-surface p-8 sm:p-12">
            <h2 className="text-2xl font-semibold tracking-tight">{section.heading ?? `About ${shop.name}`}</h2>
            <p className="mt-4 max-w-2xl leading-relaxed text-store-muted">{shop.description}</p>
          </div>
        </section>
      );
  }
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 py-20">
      <div className="h-12 w-2/3 rounded bg-black/5" />
      <div className="mt-4 h-6 w-1/2 rounded bg-black/5" />
    </div>
  );
}

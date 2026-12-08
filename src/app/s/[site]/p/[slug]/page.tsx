import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getProduct, getShop } from "@/db/queries/storefront";
import { imageUrl } from "@/lib/images";
import { ProductGallery } from "@/components/store/gallery";
import { Price, ProductImage, StockBadge, WhatsAppOrderButton } from "@/components/store/product";

export async function generateMetadata({ params }: PageProps<"/s/[site]/p/[slug]">): Promise<Metadata> {
  const { site, slug } = await params;
  const shop = await getShop(site);
  const product = shop ? await getProduct(shop.id, slug) : null;
  if (!product) return { title: "Product not found" };
  return {
    title: product.name,
    description: product.description ?? undefined,
    // Link previews on WhatsApp/Instagram show the product photo.
    openGraph: product.images[0] ? { images: [imageUrl(product.images[0], 1200, "fit")] } : undefined,
  };
}

export default function ProductPage({ params }: PageProps<"/s/[site]/p/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-6xl animate-pulse px-4 py-10" />}>
      <ProductDetails params={params} />
    </Suspense>
  );
}

async function ProductDetails({ params }: Pick<PageProps<"/s/[site]/p/[slug]">, "params">) {
  const { site, slug } = await params;
  const shop = await getShop(site);
  if (!shop) notFound();
  // Scoped by shop.id: a slug from another shop can never resolve here.
  const product = await getProduct(shop.id, slug);
  if (!product) notFound();

  const soldOut = product.type === "good" && product.stock === 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Link href="/#products" className="text-sm text-store-muted hover:text-store-primary">
        ← Back to shop
      </Link>
      <div className="mt-6 grid gap-10 md:grid-cols-2">
        {product.images.length > 0 ? (
          <ProductGallery name={product.name} images={product.images} />
        ) : (
          <ProductImage name={product.name} images={[]} className="aspect-square w-full rounded-3xl" />
        )}
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <StockBadge stock={product.stock} type={product.type} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{product.name}</h1>
          <div className="text-xl">
            <Price priceMinor={product.priceMinor} compareAtPriceMinor={product.compareAtPriceMinor} />
          </div>
          {product.description && <p className="leading-relaxed text-store-muted">{product.description}</p>}
          {soldOut ? (
            <p className="font-medium text-store-muted">Currently sold out.</p>
          ) : (
            <WhatsAppOrderButton shop={shop} productName={product.name} priceMinor={product.priceMinor} />
          )}
        </div>
      </div>
    </div>
  );
}

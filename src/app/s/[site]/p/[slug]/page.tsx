import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCart } from "@/components/store/cart-ui";
import { ProductGallery } from "@/components/store/gallery";
import { Price, ProductGrid, ProductImage, sectionHeading, StockBadge, storeButton, WhatsAppOrderButton } from "@/components/store/product";
import { getCategories, getProduct, getRelatedProducts, getShop, type Shop } from "@/db/queries/storefront";
import type { Product } from "@/db/schema";
import { DEFAULT_DURATION, durationLabel, whereText } from "@/lib/booking";
import { imageUrl } from "@/lib/images";
import { formatMoney } from "@/lib/money";
import { shopBaseUrl } from "@/lib/platform";

export async function generateMetadata({ params }: PageProps<"/s/[site]/p/[slug]">): Promise<Metadata> {
  const { site, slug } = await params;
  const shop = await getShop(site);
  const product = shop ? await getProduct(shop.id, slug) : null;
  if (!shop || !product) return { title: "Product not found" };
  const description = product.description?.slice(0, 160) ?? `${product.name} from ${shop.name}.`;
  return {
    title: product.name,
    description,
    alternates: { canonical: `/p/${product.slug}` },
    // Link previews on WhatsApp/Instagram show the product photo. (A page's
    // openGraph replaces the layout's entirely, so shop-wide fields are repeated.)
    openGraph: {
      type: "website",
      siteName: shop.name,
      locale: "en_GH",
      title: product.name,
      description,
      url: `/p/${product.slug}`,
      images: product.images[0] ? [imageUrl(product.images[0], 1200, "fit")] : undefined,
    },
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

  const [cats, related] = await Promise.all([getCategories(shop.id), getRelatedProducts(shop.id, product.id, product.categoryId)]);
  const category = cats.find((c) => c.id === product.categoryId);
  const soldOut = product.type === "good" && product.stock === 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <ProductJsonLd shop={shop} product={product} />
      <nav aria-label="Breadcrumb" className="text-sm text-store-muted">
        <Link href="/" className="hover:text-store-primary">
          Home
        </Link>
        {category && (
          <>
            <span className="mx-2">/</span>
            <Link href={`/c/${category.slug}`} className="hover:text-store-primary">
              {category.name}
            </Link>
          </>
        )}
      </nav>

      <div className="mt-6 grid gap-10 md:grid-cols-2">
        {product.images.length > 0 ? (
          <ProductGallery name={product.name} images={product.images} />
        ) : (
          <ProductImage name={product.name} images={[]} className="aspect-square w-full rounded-store" />
        )}
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <StockBadge stock={product.stock} type={product.type} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl bold:font-black bold:uppercase minimal:font-light">{product.name}</h1>
          <div className="text-xl">
            <Price priceMinor={product.priceMinor} compareAtPriceMinor={product.compareAtPriceMinor} />
          </div>
          {product.description && <p className="whitespace-pre-line leading-relaxed text-store-muted">{product.description}</p>}
          {product.type === "service" && (
            <p className="text-sm">
              🕒 {durationLabel(product.durationMinutes ?? DEFAULT_DURATION)} · 📍 {whereText(product.serviceLocation ?? "shop", shop.location, null)}
            </p>
          )}
          {soldOut ? (
            <p className="font-medium text-store-muted">Currently sold out.</p>
          ) : (
            <>
              {product.type === "service" ? (
                <Link href={`/book/${product.slug}`} className={`${storeButton} self-start`}>
                  Book a time
                </Link>
              ) : (
                <AddToCart
                  product={{
                    productId: product.id,
                    slug: product.slug,
                    name: product.name,
                    priceMinor: product.priceMinor,
                    image: product.images[0] ?? null,
                    maxQuantity: product.stock,
                  }}
                />
              )}
              {shop.whatsapp && (
                <p className="text-sm text-store-muted">
                  Questions first? <WhatsAppOrderButton shop={shop} productName={product.name} priceMinor={product.priceMinor} variant="link" />
                </p>
              )}
            </>
          )}
          <p className="text-sm">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${product.name} from ${shop.name} (${formatMoney(product.priceMinor)}): ${shopBaseUrl(shop)}/p/${product.slug}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-store-primary underline"
            >
              Share on WhatsApp
            </a>
          </p>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20">
          <h2 className={sectionHeading}>{category ? `More ${category.name}` : "You may also like"}</h2>
          <ProductGrid products={related} />
        </section>
      )}
    </div>
  );
}

/**
 * schema.org Product data: lets Google show price and availability in search
 * results for the shop's own site.
 */
function ProductJsonLd({ shop, product }: { shop: Shop; product: Product }) {
  const url = `${shopBaseUrl(shop)}/p/${product.slug}`;
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    image: product.images.map((src) => imageUrl(src, 1200, "fit")),
    url,
    brand: { "@type": "Brand", name: shop.name },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "GHS",
      price: (product.priceMinor / 100).toFixed(2),
      availability:
        product.type === "good" && product.stock === 0 ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      seller: { "@type": "Organization", name: shop.name },
    },
  };
  // Escape "<" so product text can never close the script tag.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

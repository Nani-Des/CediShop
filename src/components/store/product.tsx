import Link from "next/link";
import type { ProductCard as ProductCardData, Shop } from "@/db/queries/storefront";
import { imageSrcSet, imageUrl } from "@/lib/images";
import { formatMoney } from "@/lib/money";

/**
 * Square product photo, served by Cloudinary at the size the layout needs
 * (`sizes`), in WebP/AVIF where the phone supports it.
 */
export function ProductImage({
  name,
  images,
  className = "",
  sizes = "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw",
  priority = false,
}: {
  name: string;
  images: string[];
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  if (images[0]) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl(images[0], 600)}
        srcSet={imageSrcSet(images[0], [300, 600, 900, 1200])}
        sizes={sizes}
        alt={name}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className={`object-cover ${className}`}
      />
    );
  }
  // No photo yet: a tinted tile with the product's first letter.
  return (
    <div
      aria-hidden
      className={`grid place-items-center bg-linear-to-br from-store-surface to-store-primary/20 text-4xl font-bold text-store-primary/60 ${className}`}
    >
      {name.slice(0, 1)}
    </div>
  );
}

export function Price({ priceMinor, compareAtPriceMinor }: { priceMinor: number; compareAtPriceMinor: number | null }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="font-semibold">{formatMoney(priceMinor)}</span>
      {compareAtPriceMinor && compareAtPriceMinor > priceMinor && (
        <span className="text-sm text-store-muted line-through">{formatMoney(compareAtPriceMinor)}</span>
      )}
    </span>
  );
}

export function StockBadge({ stock, type }: { stock: number | null; type: "good" | "service" }) {
  if (type === "service") return <Badge>Service</Badge>;
  if (stock === 0) return <Badge muted>Sold out</Badge>;
  if (stock !== null && stock <= 5) return <Badge>Only {stock} left</Badge>;
  return null;
}

function Badge({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        muted ? "bg-store-muted/20 text-store-muted" : "bg-store-primary text-store-primary-fg"
      }`}
    >
      {children}
    </span>
  );
}

export function ProductCard({ product }: { product: ProductCardData }) {
  return (
    <Link href={`/p/${product.slug}`} className="group block">
      <div className="relative overflow-hidden rounded-2xl">
        <ProductImage
          name={product.name}
          images={product.images}
          className="aspect-square w-full transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute left-3 top-3">
          <StockBadge stock={product.stock} type={product.type} />
        </div>
      </div>
      <div className="mt-3 space-y-1">
        <h3 className="font-medium leading-snug group-hover:text-store-primary">{product.name}</h3>
        <Price priceMinor={product.priceMinor} compareAtPriceMinor={product.compareAtPriceMinor} />
      </div>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ProductCardData[] }) {
  if (products.length === 0) {
    return <p className="text-store-muted">No products yet — check back soon.</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

/**
 * Until checkout ships (Modules 5–6), shoppers order via WhatsApp — the way
 * most student businesses already sell. This stays as an option afterwards.
 */
export function WhatsAppOrderButton({ shop, productName, priceMinor }: { shop: Shop; productName: string; priceMinor: number }) {
  if (!shop.whatsapp) return null;
  const text = `Hi ${shop.name}! I'd like to order: ${productName} (${formatMoney(priceMinor)}).`;
  return (
    <a
      href={`https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-12 items-center justify-center rounded-full bg-store-primary px-8 font-medium text-store-primary-fg transition-opacity hover:opacity-90"
    >
      Order on WhatsApp
    </a>
  );
}

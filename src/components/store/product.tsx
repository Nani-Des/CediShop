import Link from "next/link";
import type { ProductCard as ProductCardData, Shop } from "@/db/queries/storefront";
import { imageSrcSet, imageUrl } from "@/lib/images";
import { formatMoney } from "@/lib/money";

/*
 * Storefront building blocks. Template differences are expressed with the
 * `classic:` / `bold:` / `minimal:` variants (see globals.css) and the
 * `rounded-store` radius each template sets — one set of components, three looks.
 */

/** Shared button look: pill in Classic, square in Bold, subtle in Minimal. */
export const storeButton =
  "inline-flex h-12 items-center justify-center rounded-full bg-store-primary px-8 font-medium text-store-primary-fg transition-opacity hover:opacity-90 bold:rounded-none bold:uppercase bold:tracking-wider bold:font-bold minimal:rounded-store minimal:h-11";

/** Outlined twin of storeButton, for the second choice. */
export const storeButtonSecondary =
  "inline-flex h-12 items-center justify-center rounded-full border-2 border-store-primary px-8 font-medium text-store-primary transition-colors hover:bg-store-primary/10 bold:rounded-none bold:uppercase bold:tracking-wider bold:font-bold minimal:rounded-store minimal:h-11";

/** Section headings: uppercase and heavy in Bold, centred and light in Minimal. */
export const sectionHeading =
  "mb-6 text-2xl font-semibold tracking-tight bold:text-3xl bold:font-black bold:uppercase minimal:text-center minimal:text-xl minimal:font-normal minimal:tracking-wide";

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
      <span className="font-semibold minimal:font-normal">{formatMoney(priceMinor)}</span>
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
      className={`rounded-full px-2 py-0.5 text-xs font-medium bold:rounded-none bold:uppercase minimal:rounded-sm ${
        muted ? "bg-store-bg/90 text-store-muted" : "bg-store-primary text-store-primary-fg"
      }`}
    >
      {children}
    </span>
  );
}

export function ProductCard({ product }: { product: ProductCardData }) {
  return (
    <Link href={`/p/${product.slug}`} className="group block">
      <div className="relative overflow-hidden rounded-store bold:border-2 bold:border-store-fg">
        <ProductImage
          name={product.name}
          images={product.images}
          className="aspect-square w-full transition-transform duration-300 group-hover:scale-105 minimal:group-hover:scale-100 minimal:group-hover:opacity-90"
        />
        <div className="absolute left-3 top-3">
          <StockBadge stock={product.stock} type={product.type} />
        </div>
      </div>
      <div className="mt-3 space-y-1 minimal:text-center">
        <h3 className="font-medium leading-snug group-hover:text-store-primary bold:font-bold bold:uppercase bold:tracking-tight minimal:font-normal">
          {product.name}
        </h3>
        <div className="minimal:flex minimal:justify-center minimal:text-store-muted">
          <Price priceMinor={product.priceMinor} compareAtPriceMinor={product.compareAtPriceMinor} />
        </div>
      </div>
    </Link>
  );
}

export function ProductGrid({ products, empty = "No products yet — check back soon." }: { products: ProductCardData[]; empty?: string }) {
  if (products.length === 0) {
    return <p className="text-store-muted minimal:text-center">{empty}</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 minimal:gap-x-8 minimal:gap-y-12 minimal:lg:grid-cols-3">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

/** Shoppers can still message the shop on WhatsApp — how most student businesses already sell. */
export function WhatsAppOrderButton({
  shop,
  productName,
  priceMinor,
  variant = "button",
}: {
  shop: Shop;
  productName: string;
  priceMinor: number;
  variant?: "button" | "link";
}) {
  if (!shop.whatsapp) return null;
  const href = `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(`Hi ${shop.name}! I have a question about ${productName} (${formatMoney(priceMinor)}).`)}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={variant === "link" ? "font-medium text-store-primary underline" : storeButton}
    >
      {variant === "link" ? "Chat on WhatsApp" : "Order on WhatsApp"}
    </a>
  );
}

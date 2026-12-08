import Link from "next/link";
import type { Shop } from "@/db/queries/storefront";
import { imageUrl } from "@/lib/images";
import { PROTOCOL, ROOT_DOMAIN } from "@/lib/platform";

export function StoreHeader({ shop }: { shop: Shop }) {
  return (
    <header className="sticky top-0 z-10 border-b border-store-muted/15 bg-store-bg/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-3">
          {shop.theme.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(shop.theme.logoUrl, 96)} alt="" className="h-9 w-9 rounded-full object-cover" />
          ) : (
            <span className="grid h-9 w-9 place-items-center rounded-full bg-store-primary text-sm font-bold text-store-primary-fg">
              {initials(shop.name)}
            </span>
          )}
          <span className="text-lg font-semibold tracking-tight">{shop.name}</span>
        </Link>
        <nav className="flex items-center gap-6 text-sm">
          <Link href="/#products" className="hover:text-store-primary">
            Shop
          </Link>
          <Link href="/#about" className="hover:text-store-primary">
            About
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function StoreFooter({ shop }: { shop: Shop }) {
  return (
    <footer className="mt-16 border-t border-store-muted/15 bg-store-surface">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:grid-cols-3">
        <div>
          <p className="font-semibold">{shop.name}</p>
          {shop.tagline && <p className="mt-1 text-store-muted">{shop.tagline}</p>}
        </div>
        <div className="space-y-1 text-store-muted">
          {shop.location && <p>📍 {shop.location}</p>}
          {shop.contactPhone && <p>📞 {shop.contactPhone}</p>}
        </div>
        <div className="text-store-muted sm:text-right">
          <p>© {shop.name}</p>
          {/* Free plan shows platform branding; Pro removes it (Module 10). */}
          {shop.plan === "free" && (
            <a href={`${PROTOCOL}://${ROOT_DOMAIN}`} className="mt-1 inline-block text-xs hover:underline">
              Powered by CediShop
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

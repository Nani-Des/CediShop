import Link from "next/link";
import type { Shop } from "@/db/queries/storefront";
import { imageUrl } from "@/lib/images";
import { CartButton } from "./cart-ui";
import { PROTOCOL, ROOT_DOMAIN } from "@/lib/platform";

export function StoreHeader({ shop }: { shop: Shop }) {
  const visible = new Set(shop.theme.sections.filter((s) => !s.hidden).map((s) => s.type));
  return (
    <header className="sticky top-0 z-10 border-b border-store-muted/15 bg-store-bg/90 backdrop-blur bold:border-b-2 bold:border-store-fg">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 minimal:h-20">
        <Link href="/" className="flex min-w-0 items-center gap-3">
          {shop.theme.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(shop.theme.logoUrl, 96)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover bold:rounded-none" />
          ) : (
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-store-primary text-sm font-bold text-store-primary-fg bold:rounded-none">
              {initials(shop.name)}
            </span>
          )}
          <span className="truncate text-lg font-semibold tracking-tight bold:font-black bold:uppercase minimal:font-normal minimal:tracking-widest minimal:uppercase minimal:text-base">
            {shop.name}
          </span>
        </Link>
        <nav className="flex items-center gap-3 text-sm sm:gap-5 bold:font-semibold bold:uppercase">
          <Link href="/#products" className="hidden hover:text-store-primary sm:inline">
            Shop
          </Link>
          {visible.has("about") && shop.description && (
            <Link href="/#about" className="hidden hover:text-store-primary sm:inline">
              About
            </Link>
          )}
          <SearchBox />
          <CartButton />
        </nav>
      </div>
    </header>
  );
}

/** Plain GET form → /search?q=… Works without JavaScript. */
function SearchBox() {
  return (
    <form action="/search" role="search" className="relative">
      <label htmlFor="store-search" className="sr-only">
        Search products
      </label>
      <input
        id="store-search"
        name="q"
        type="search"
        placeholder="Search"
        className="h-9 w-28 rounded-full border border-store-muted/30 bg-store-bg pl-8 pr-3 text-sm text-store-fg outline-none transition-[width] placeholder:text-store-muted focus:w-44 focus:border-store-primary sm:w-40 sm:focus:w-56 bold:rounded-none minimal:rounded-store"
      />
      <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-store-muted">
        <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 3.47 9.77l3.63 3.63a.75.75 0 1 0 1.06-1.06l-3.63-3.63A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z" clipRule="evenodd" />
      </svg>
    </form>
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

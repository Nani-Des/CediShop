/** e.g. "cedishop.online" in production, "localhost:3000" in development. */
export const ROOT_DOMAIN = (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3000").toLowerCase();

/** The platform's public domain, also in development (for text and email addresses, never for links). */
export const BRAND_DOMAIN = ROOT_DOMAIN.startsWith("localhost") ? "cedishop.online" : ROOT_DOMAIN.split(":")[0];

export const PROTOCOL = ROOT_DOMAIN.startsWith("localhost") ? "http" : "https";

/** Subdomains that belong to the platform and can never be used as shop slugs. */
export const RESERVED_SUBDOMAINS = new Set([
  "www", "app", "admin", "api", "dashboard", "mail", "help", "support",
  "blog", "status", "docs", "static", "assets", "cdn", "shop", "store",
]);

export type HostTarget =
  | { kind: "platform" } // cedishop.online — marketing site
  | { kind: "app" } // app.cedishop.online — merchant dashboard
  | { kind: "admin" } // admin.cedishop.online — super admin
  | { kind: "store"; site: string }; // slug or custom domain

/**
 * Decides which part of CediShop a hostname belongs to.
 * Pure function: no DB access, so it is cheap enough to run in the proxy on every request.
 */
export function resolveHost(rawHost: string | null, rootDomain = ROOT_DOMAIN): HostTarget {
  const host = (rawHost ?? "").toLowerCase().trim().replace(/^www\./, "");
  if (!host || host === rootDomain) return { kind: "platform" };

  // Vercel preview deployments (cedishop-git-branch.vercel.app) show the platform.
  if (host.endsWith(".vercel.app")) return { kind: "platform" };

  const suffix = `.${rootDomain}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    if (sub === "app") return { kind: "app" };
    if (sub === "admin") return { kind: "admin" };
    if (RESERVED_SUBDOMAINS.has(sub) || sub.includes(".")) return { kind: "platform" };
    return { kind: "store", site: sub };
  }

  // Anything else is a merchant's custom domain: strip the port.
  return { kind: "store", site: host.split(":")[0] };
}

/** Absolute URL on the merchant dashboard host, e.g. https://app.cedishop.online/login */
export function appUrl(path = "/") {
  return `${PROTOCOL}://app.${ROOT_DOMAIN}${path}`;
}

/** Only allow same-site relative paths as post-login destinations (blocks open redirects). */
export function safeNextPath(next: string | null | undefined, fallback = "/") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

export function storeUrl(slug: string, path = "/") {
  return `${PROTOCOL}://${slug}.${ROOT_DOMAIN}${path}`;
}

/**
 * The address search engines and link previews should use for a shop: its
 * own domain while one is connected, otherwise its CediShop subdomain.
 */
export function shopBaseUrl(shop: { slug: string; customDomain?: string | null }) {
  return shop.customDomain ? `https://${shop.customDomain}` : storeUrl(shop.slug, "");
}

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;

export function isValidSlug(slug: string) {
  return SLUG_PATTERN.test(slug) && !RESERVED_SUBDOMAINS.has(slug);
}

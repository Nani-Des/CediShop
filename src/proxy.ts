import { NextResponse, type NextRequest } from "next/server";
import { liveDomainFor } from "@/db/domain-redirects";
import { resolveHost } from "@/lib/platform";
import { copyCookies, withSupabaseSession } from "@/lib/supabase/proxy";

/** Dashboard pages reachable without being logged in. */
const PUBLIC_APP_PATHS = new Set(["/login", "/signup", "/forgot-password", "/check-email", "/auth/callback"]);
/** The staff invite page asks visitors to log in itself, so they know why. */
const isPublicAppPath = (path: string) => PUBLIC_APP_PATHS.has(path) || path.startsWith("/invite/");
/** Pages a logged-in merchant has no reason to see. */
const GUEST_ONLY_PATHS = new Set(["/login", "/signup", "/forgot-password"]);

/**
 * Multi-tenant router. Runs before every page request and rewrites the URL
 * (invisibly to the visitor) to the part of the app that serves this host:
 *
 *   kofibakes.cedishop.online/p/meat-pie  →  /s/kofibakes/p/meat-pie
 *   kofibakes.com/p/meat-pie           →  /s/kofibakes.com/p/meat-pie
 *   app.cedishop.online/products          →  /app/products
 *   admin.cedishop.online/shops           →  /admin/shops
 *   cedishop.online/pricing               →  /pricing
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl;
  // Prefer x-forwarded-host: Vercel/reverse proxies set it to the visitor's real
  // hostname, and Next.js forwards it when a Server Action redirect re-renders
  // the target page internally (where `host` becomes the server's own origin).
  const host = request.headers.get("x-forwarded-host")?.split(",")[0] || request.headers.get("host");
  const target = resolveHost(host);
  const path = url.pathname;

  // Internal route groups must never be reachable directly via the URL.
  const isInternal = /^\/(s|app|admin)(\/|$)/.test(path);

  // The dashboard and admin sites should never appear in search results.
  if (path === "/robots.txt" && (target.kind === "app" || target.kind === "admin")) {
    return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
  }

  switch (target.kind) {
    case "platform":
      if (isInternal) return NextResponse.rewrite(new URL("/not-found", url));
      return NextResponse.next();
    case "app": {
      // Verify/refresh the Supabase session, then route. Pages still re-check
      // through the Data Access Layer (src/lib/auth/dal.ts).
      const dest = new URL(`/app${path === "/" ? "" : path}${url.search}`, url);
      const { response, userId } = await withSupabaseSession(request, () =>
        NextResponse.rewrite(dest, { request: { headers: request.headers } }),
      );
      if (!userId && !isPublicAppPath(path)) {
        return copyCookies(response, NextResponse.redirect(new URL("/login", url)));
      }
      if (userId && GUEST_ONLY_PATHS.has(path)) {
        return copyCookies(response, NextResponse.redirect(new URL("/", url)));
      }
      return response;
    }
    case "admin": {
      // Its own login, separate from the dashboard's: cookies stay on the admin host.
      // Who counts as an admin is checked by requireAdmin() on every page and action.
      const dest = new URL(`/admin${path === "/" ? "" : path}${url.search}`, url);
      const { response, userId } = await withSupabaseSession(request, () =>
        NextResponse.rewrite(dest, { request: { headers: request.headers } }),
      );
      if (!userId && path !== "/login") return copyCookies(response, NextResponse.redirect(new URL("/login", url)));
      return response;
    }
    case "store": {
      // A shop with its own domain: send visitors there from the CediShop address.
      // Only whole pages. A form or in-page navigation already under way finishes
      // here (browsers label those "empty"), as does the Design page's preview frame.
      const dest = request.headers.get("sec-fetch-dest");
      const isPage = (request.method === "GET" || request.method === "HEAD") && (!dest || dest === "document");
      if (isPage && !target.site.includes(".")) {
        const domain = await liveDomainFor(target.site);
        // Temporary (307): browsers must not remember it in case the domain is disconnected.
        if (domain) return NextResponse.redirect(`https://${domain}${path}${url.search}`, 307);
      }
      return NextResponse.rewrite(
        new URL(`/s/${encodeURIComponent(target.site)}${path === "/" ? "" : path}${url.search}`, url),
      );
    }
  }
}

export const config = {
  // Skip API routes, Next internals and any file with an extension (images, fonts…).
  // sitemap.xml and robots.txt are listed explicitly because each shop serves its own.
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)", "/sitemap.xml", "/robots.txt"],
};

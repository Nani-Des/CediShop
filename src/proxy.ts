import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "@/lib/platform";
import { copyCookies, withSupabaseSession } from "@/lib/supabase/proxy";

/** Dashboard pages reachable without being logged in. */
const PUBLIC_APP_PATHS = new Set(["/login", "/signup", "/forgot-password", "/check-email", "/auth/callback"]);
/** Pages a logged-in merchant has no reason to see. */
const GUEST_ONLY_PATHS = new Set(["/login", "/signup", "/forgot-password"]);

/**
 * Multi-tenant router. Runs before every page request and rewrites the URL
 * (invisibly to the visitor) to the part of the app that serves this host:
 *
 *   kofibakes.cedishop.com/p/meat-pie  →  /s/kofibakes/p/meat-pie
 *   kofibakes.com/p/meat-pie           →  /s/kofibakes.com/p/meat-pie
 *   app.cedishop.com/products          →  /app/products
 *   admin.cedishop.com/shops           →  /admin/shops
 *   cedishop.com/pricing               →  /pricing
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
      if (!userId && !PUBLIC_APP_PATHS.has(path)) {
        return copyCookies(response, NextResponse.redirect(new URL("/login", url)));
      }
      if (userId && GUEST_ONLY_PATHS.has(path)) {
        return copyCookies(response, NextResponse.redirect(new URL("/", url)));
      }
      return response;
    }
    case "admin":
      return NextResponse.rewrite(new URL(`/admin${path === "/" ? "" : path}${url.search}`, url));
    case "store":
      return NextResponse.rewrite(
        new URL(`/s/${encodeURIComponent(target.site)}${path === "/" ? "" : path}${url.search}`, url),
      );
  }
}

export const config = {
  // Skip API routes, Next internals and any file with an extension (images, fonts…).
  // sitemap.xml and robots.txt are listed explicitly because each shop serves its own.
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)", "/sitemap.xml", "/robots.txt"],
};

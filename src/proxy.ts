import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "@/lib/platform";

// Kept in sync with SESSION_COOKIE in src/lib/auth/session.ts (not imported, to keep the proxy bundle tiny).
const SESSION_COOKIE = "cs_session";
const PUBLIC_APP_PATHS = new Set(["/login", "/signup"]);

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
export function proxy(request: NextRequest) {
  const url = request.nextUrl;
  // Prefer x-forwarded-host: Vercel/reverse proxies set it to the visitor's real
  // hostname, and Next.js forwards it when a Server Action redirect re-renders
  // the target page internally (where `host` becomes the server's own origin).
  const host = request.headers.get("x-forwarded-host")?.split(",")[0] || request.headers.get("host");
  const target = resolveHost(host);
  const path = url.pathname;

  // Internal route groups must never be reachable directly via the URL.
  const isInternal = /^\/(s|app|admin)(\/|$)/.test(path);

  switch (target.kind) {
    case "platform":
      if (isInternal) return NextResponse.rewrite(new URL("/not-found", url));
      return NextResponse.next();
    case "app": {
      // Optimistic check only (cookie present?). The real session check runs in
      // the dashboard's Data Access Layer (src/lib/auth/dal.ts).
      const isPublic = PUBLIC_APP_PATHS.has(path);
      if (!isPublic && !request.cookies.has(SESSION_COOKIE)) {
        return NextResponse.redirect(new URL("/login", url));
      }
      return NextResponse.rewrite(new URL(`/app${path === "/" ? "" : path}${url.search}`, url));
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
  // Skip API routes, Next internals and any file with an extension (images, robots.txt…).
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};

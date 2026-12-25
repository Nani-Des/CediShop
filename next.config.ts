import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { PROTOCOL, ROOT_DOMAIN } from "./src/lib/platform";

// The live site needs its real domain at build time: without it every link points to localhost.
if (process.env.VERCEL_ENV === "production" && (!process.env.NEXT_PUBLIC_ROOT_DOMAIN || ROOT_DOMAIN.startsWith("localhost") || ROOT_DOMAIN.endsWith(".vercel.app"))) {
  throw new Error(
    `NEXT_PUBLIC_ROOT_DOMAIN is "${process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? ""}". Set it to your domain (e.g. cedishop.online) in Vercel → Settings → Environment Variables, as Config, then redeploy.`,
  );
}

const securityHeaders = [
  // Only our dashboard may show a shop in a frame (the Design page's preview). Stops "clickjacking".
  { key: "Content-Security-Policy", value: `frame-ancestors 'self' ${PROTOCOL}://app.${ROOT_DOMAIN}; object-src 'none'; base-uri 'self'` },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see the shop's address, never the full link to someone's receipt.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Browsers ignore this one over plain http, so it does nothing in development.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // With a token, the build uploads source maps so reports show our code instead of minified code.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});

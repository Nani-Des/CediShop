import { connection } from "next/server";
import { Suspense } from "react";

/**
 * Storefront metadata (title, icon, share image) depends on which shop is
 * being viewed, so every storefront page renders per request. Pages with no
 * request-time content of their own (like the cart, which lives in the
 * browser) include this so Next.js knows that's intended.
 */
export function RequestTime() {
  return (
    <Suspense fallback={null}>
      <Marker />
    </Suspense>
  );
}

async function Marker() {
  await connection();
  return null;
}

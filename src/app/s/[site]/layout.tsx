import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getShop } from "@/db/queries/storefront";
import { StoreFooter, StoreHeader } from "@/components/store/chrome";
import { storeFontVariables } from "@/lib/fonts";
import { themeStyle } from "@/lib/theme";

export async function generateMetadata({ params }: LayoutProps<"/s/[site]">): Promise<Metadata> {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) return { title: "Shop not found" };
  return {
    title: { default: shop.name, template: `%s · ${shop.name}` },
    description: shop.tagline ?? shop.description ?? undefined,
  };
}

/**
 * Every storefront renders inside this shell. The shop's theme becomes CSS
 * variables here, so all components below use the shop's own colours & font —
 * there is no trace of other shops or of CediShop's marketing site.
 */
export default function StoreLayout({ children, params }: LayoutProps<"/s/[site]">) {
  return (
    <div className={`${storeFontVariables} flex min-h-full flex-1 flex-col`}>
      <Suspense fallback={<div className="min-h-screen animate-pulse bg-zinc-50" />}>
        <StoreShell params={params}>{children}</StoreShell>
      </Suspense>
      <Suspense fallback={null}>
        <RequestTimeMarker />
      </Suspense>
    </div>
  );
}

/**
 * Storefront metadata (title, description) depends on which shop is being
 * viewed, so the route is intentionally rendered per request. Shop data itself
 * is still served from the `use cache` layer in db/queries/storefront.ts.
 */
async function RequestTimeMarker() {
  await connection();
  return null;
}

async function StoreShell({ params, children }: Pick<LayoutProps<"/s/[site]">, "params" | "children">) {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) notFound();

  return (
    <div
      style={themeStyle(shop.theme.colors, shop.theme.font)}
      className="flex min-h-full flex-1 flex-col bg-store-bg font-store text-store-fg"
    >
      <StoreHeader shop={shop} />
      <main className="flex-1">{children}</main>
      <StoreFooter shop={shop} />
    </div>
  );
}

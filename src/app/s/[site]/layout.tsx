import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getShop } from "@/db/queries/storefront";
import { StoreFooter, StoreHeader } from "@/components/store/chrome";
import { storeFontVariables } from "@/lib/fonts";
import { imageUrl } from "@/lib/images";
import { shopBaseUrl } from "@/lib/platform";
import { themeStyle } from "@/lib/theme";

export async function generateMetadata({ params }: LayoutProps<"/s/[site]">): Promise<Metadata> {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) return { title: "Shop not found" };
  const base = shopBaseUrl(shop);
  const description = shop.tagline ?? shop.description?.slice(0, 160) ?? `Shop online with ${shop.name}.`;
  const shareImage = shop.theme.bannerUrl ?? shop.theme.logoUrl;
  return {
    // Every page's canonical/OG URLs resolve against the shop's own address.
    metadataBase: new URL(base),
    title: { default: shop.name, template: `%s · ${shop.name}` },
    description,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: shop.name,
      title: shop.name,
      description,
      url: "/",
      locale: "en_GH",
      images: shareImage ? [imageUrl(shareImage, 1200, "fit")] : undefined,
    },
    twitter: { card: shareImage ? "summary_large_image" : "summary" },
    // The shop's logo as its browser-tab icon — never CediShop's.
    icons: shop.theme.logoUrl ? { icon: imageUrl(shop.theme.logoUrl, 64), apple: imageUrl(shop.theme.logoUrl, 180) } : undefined,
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
      data-template={shop.theme.template}
      style={themeStyle(shop.theme.colors, shop.theme.font)}
      className="flex min-h-full flex-1 flex-col bg-store-bg font-store text-store-fg"
    >
      <StoreHeader shop={shop} />
      <main className="flex-1">{children}</main>
      <StoreFooter shop={shop} />
    </div>
  );
}

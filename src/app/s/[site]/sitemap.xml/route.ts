import { getShop, getSitemapEntries } from "@/db/queries/storefront";
import { shopBaseUrl } from "@/lib/platform";

/**
 * Each shop's own sitemap at <shop>/sitemap.xml (the proxy maps it here), so
 * search engines find every product. Only this shop's visible pages are listed.
 */
export async function GET(_req: Request, { params }: RouteContext<"/s/[site]/sitemap.xml">) {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) return new Response("Not found", { status: 404 });

  const base = shopBaseUrl(shop);
  const { products, categories } = await getSitemapEntries(shop.id);
  const urls = [
    { loc: `${base}/`, lastmod: shop.updatedAt },
    ...categories.map((slug) => ({ loc: `${base}/c/${slug}`, lastmod: null })),
    ...products.map((p) => ({ loc: `${base}/p/${p.slug}`, lastmod: p.updatedAt })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map((u) => `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : ""}</url>`)
  .join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

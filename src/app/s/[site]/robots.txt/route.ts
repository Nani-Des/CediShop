import { getShop } from "@/db/queries/storefront";
import { shopBaseUrl } from "@/lib/platform";

/** Each shop's robots.txt: allow everything except search results, point to its sitemap. */
export async function GET(_req: Request, { params }: RouteContext<"/s/[site]/robots.txt">) {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) return new Response("User-agent: *\nDisallow: /\n", { status: 404 });
  const body = `User-agent: *\nAllow: /\nDisallow: /search\n\nSitemap: ${shopBaseUrl(shop)}/sitemap.xml\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

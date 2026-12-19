import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { tenants } from "@/db/schema";

/**
 * Which domain a shop's CediShop address forwards to, for the proxy. The proxy
 * can't use Next's cache, so answers are remembered here for half a minute per
 * server: one small query per shop instead of one per page view.
 */
const TTL_MS = 30_000;
const MAX_ENTRIES = 5_000;
const remembered = new Map<string, { domain: string | null; until: number }>();

export async function liveDomainFor(slug: string): Promise<string | null> {
  const hit = remembered.get(slug);
  if (hit && hit.until > Date.now()) return hit.domain;
  try {
    const [row] = await db
      .select({ domain: tenants.customDomain })
      .from(tenants)
      .where(and(eq(tenants.slug, slug), eq(tenants.status, "active")))
      .limit(1);
    const domain = row?.domain ?? null;
    if (remembered.size >= MAX_ENTRIES) remembered.clear();
    remembered.set(slug, { domain, until: Date.now() + TTL_MS });
    return domain;
  } catch (err) {
    // The shop still works at this address, so never fail a page over this.
    console.error("Couldn't look up the shop's domain", err);
    return null;
  }
}

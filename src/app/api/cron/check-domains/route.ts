import { revalidateTag } from "next/cache";
import { checkDomain, listDomainsToCheck } from "@/db/domains";
import { siteTag, tenantTag } from "@/db/queries/storefront";
import { domainsConfigured } from "@/lib/vercel";

/**
 * Re-checks merchants' domains: puts finished ones live without the merchant
 * coming back to press "Check now", and returns a shop to its CediShop address
 * when its domain lapses. Schedule it hourly (same CRON_SECRET as expire-orders).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!domainsConfigured()) return Response.json({ checked: 0, changed: 0, failed: 0 });

  let changed = 0;
  let failed = 0;
  const due = await listDomainsToCheck();
  for (const { tenantId, domain } of due) {
    try {
      const result = await checkDomain(tenantId);
      if (!result?.changed) continue;
      changed++;
      revalidateTag(tenantTag(tenantId), { expire: 0 });
      revalidateTag(siteTag(result.domain), { expire: 0 });
    } catch (err) {
      failed++;
      console.error(`Domain check failed for ${domain}`, err);
    }
  }
  return Response.json({ checked: due.length, changed, failed });
}

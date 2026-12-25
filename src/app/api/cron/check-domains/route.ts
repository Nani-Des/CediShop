import { revalidateTag } from "next/cache";
import { checkDomain, listDomainsToCheck } from "@/db/domains";
import { siteTag, tenantTag } from "@/db/queries/storefront";
import { cronJob } from "@/lib/cron";
import { reportError } from "@/lib/monitoring/report";
import { domainsConfigured } from "@/lib/vercel";

export const maxDuration = 300;

/**
 * Hourly: re-checks merchants' domains. Puts finished ones live without the
 * merchant coming back to press "Check now", and returns a shop to its CediShop
 * address when its domain lapses.
 */
export const GET = cronJob("check-domains", async () => {
  if (!domainsConfigured()) return { checked: 0, changed: 0, failed: 0 };
  let changed = 0;
  let failed = 0;
  const due = await listDomainsToCheck();
  for (const { tenantId } of due) {
    try {
      const result = await checkDomain(tenantId);
      if (!result?.changed) continue;
      changed++;
      revalidateTag(tenantTag(tenantId), { expire: 0 });
      revalidateTag(siteTag(result.domain), { expire: 0 });
    } catch (err) {
      failed++;
      await reportError("cron/check-domains", err);
    }
  }
  return { checked: due.length, changed, failed };
});

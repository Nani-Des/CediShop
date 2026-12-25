import { revalidateTag } from "next/cache";
import { runPlanReminders } from "@/db/plans";
import { siteTag, tenantTag } from "@/db/queries/storefront";
import { cronJob } from "@/lib/cron";

export const maxDuration = 300;

/**
 * Daily: plan reminders (Pro ends soon, has ended, is over) and returning shops
 * whose Pro is over to their CediShop address.
 */
export const GET = cronJob("plans", async () => {
  const { notified, downgraded } = await runPlanReminders();
  for (const { tenantId, domain } of downgraded) {
    revalidateTag(tenantTag(tenantId), { expire: 0 });
    if (domain) revalidateTag(siteTag(domain), { expire: 0 });
  }
  return { notified, downgraded: downgraded.length };
});

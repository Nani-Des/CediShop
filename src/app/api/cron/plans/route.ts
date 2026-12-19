import { revalidateTag } from "next/cache";
import { runPlanReminders } from "@/db/plans";
import { siteTag, tenantTag } from "@/db/queries/storefront";

/**
 * Plan reminders (Pro ends soon, has ended, is over) and returning shops whose
 * Pro is over to their CediShop address. Schedule it daily (same CRON_SECRET).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { notified, downgraded } = await runPlanReminders();
  for (const { tenantId, domain } of downgraded) {
    revalidateTag(tenantTag(tenantId), { expire: 0 });
    if (domain) revalidateTag(siteTag(domain), { expire: 0 });
  }
  return Response.json({ notified, downgraded: downgraded.length });
}

import { revalidateTag } from "next/cache";
import { db } from "@/db";
import { releaseExpiredOrders } from "@/db/payments";
import { tenantTag } from "@/db/queries/storefront";

/**
 * Cancels online orders left unpaid past the payment window and returns their
 * stock to the shelves. Checkout does this too, but only for the shop being
 * bought from — this catches the rest. Schedule it every 10 minutes (Vercel
 * Cron sends `Authorization: Bearer $CRON_SECRET`).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const tenantIds = await releaseExpiredOrders(db);
  for (const id of tenantIds) revalidateTag(tenantTag(id), "max");
  return Response.json({ shopsUpdated: tenantIds.length });
}

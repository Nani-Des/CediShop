import { revalidateTag } from "next/cache";
import { db } from "@/db";
import { after } from "next/server";
import { notifyNewOrder, notifyPaidOnline } from "@/db/notify";
import { checkUnconfirmedPayments, releaseExpiredOrders } from "@/db/payments";
import { tenantTag } from "@/db/queries/storefront";
import { cronJob } from "@/lib/cron";

/**
 * Every 10 minutes: asks Paystack about payments nobody came back from, then
 * cancels online orders left unpaid past the payment window and returns their
 * stock. Checkout cancels too, but only for the shop being bought from.
 */
export const maxDuration = 300;

export const GET = cronJob("expire-orders", async () => {
  const checked = await checkUnconfirmedPayments();
  for (const p of checked.paid) {
    revalidateTag(tenantTag(p.tenantId), "max");
    if (p.newlyPaid) after(() => notifyNewOrder(p.orderId));
    if (p.switched) after(() => notifyPaidOnline(p.orderId));
  }
  const tenantIds = await releaseExpiredOrders(db);
  for (const id of tenantIds) revalidateTag(tenantTag(id), "max");
  return { shopsUpdated: tenantIds.length, paymentsChecked: checked.checked, foundPaid: checked.paid.length };
});

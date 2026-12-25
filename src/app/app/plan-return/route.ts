import { reportError } from "@/lib/monitoring/report";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { confirmPlanPayment } from "@/db/plans";
import { tenantTag } from "@/db/queries/storefront";
import { appUrl } from "@/lib/platform";

/** Paystack sends merchants here after paying for Pro. The webhook confirms the same payment if they never arrive. */
export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get("reference") ?? "";
  let status: string;
  try {
    const result = await confirmPlanPayment(reference);
    if (result.status === "paid" && result.newlyPaid) revalidateTag(tenantTag(result.tenantId), { expire: 0 });
    status = result.status === "unknown" ? "failed" : result.status;
  } catch (err) {
    // Paystack can't be reached right now: the webhook will finish the job.
    await reportError("plans/return", err);
    status = "pending";
  }
  return NextResponse.redirect(appUrl(`/plan?payment=${status}`));
}

import Link from "next/link";
import { requireShop } from "@/lib/auth/dal";
import { formatDate, graceEnd, planStage } from "@/lib/plans";

/** Things the merchant must know on every dashboard page: suspension, and Pro running out. */
export async function ShopNotices() {
  const { shop } = await requireShop();
  const stage = planStage(shop.storedPlan, shop.planEndsAt);
  const bar = "px-6 py-3 text-sm md:px-10";

  return (
    <>
      {shop.status === "suspended" && (
        <p role="alert" className={`${bar} bg-red-700 text-white`}>
          {shop.name} is suspended, so customers can&apos;t open it.
          {shop.suspendedReason && ` Reason: ${shop.suspendedReason}`}
        </p>
      )}
      {shop.role === "owner" && shop.planEndsAt && (stage === "ending" || stage === "grace") && (
        <p className={`${bar} bg-amber-100 text-amber-950`}>
          {stage === "ending"
            ? `Your Pro plan ends on ${formatDate(shop.planEndsAt)}.`
            : `Your Pro plan has ended. It keeps working until ${formatDate(graceEnd(shop.planEndsAt))}.`}{" "}
          <Link href="/plan" className="font-medium underline">
            Renew
          </Link>
        </p>
      )}
    </>
  );
}

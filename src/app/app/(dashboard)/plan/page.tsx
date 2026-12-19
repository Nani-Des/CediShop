import type { Metadata } from "next";
import { Suspense } from "react";
import { BuyPro } from "@/components/dashboard/buy-pro";
import { Alert } from "@/components/ui/form";
import { listPlanPayments } from "@/db/plans";
import { requireShop, type MerchantShop } from "@/lib/auth/dal";
import { formatMoney } from "@/lib/money";
import { commissionPercent } from "@/lib/payments";
import { paystackConfigured } from "@/lib/paystack";
import { formatDate, graceEnd, PERIOD_LABELS, planStage, PRO_PRICES, STAFF_LIMITS } from "@/lib/plans";

export const metadata: Metadata = { title: "Plan" };

const COMPARE: { label: string; free: string; pro: string }[] = [
  { label: "CediShop's fee on online sales", free: `${commissionPercent("free")}%`, pro: `${commissionPercent("pro")}%` },
  { label: "Your own domain (yourshop.com)", free: "No", pro: "Yes" },
  { label: "Sales figures", free: "Last 7 days", pro: "12 months, best sellers, top customers" },
  { label: "“Powered by CediShop” on your shop", free: "Shown", pro: "Removed" },
  { label: "Helpers with their own login", free: String(STAFF_LIMITS.free), pro: String(STAFF_LIMITS.pro) },
];

export default function PlanPage({ searchParams }: PageProps<"/app/plan">) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 md:p-10">
      <h1 className="text-2xl font-bold">Your plan</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <PlanDetails searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function summary(shop: MerchantShop) {
  const ends = shop.planEndsAt;
  switch (planStage(shop.storedPlan, ends)) {
    case "free":
      return "Your shop is on the Free plan.";
    case "lapsed":
      return `Pro ended on ${formatDate(ends!)}. Your shop is on the Free plan.`;
    case "grace":
      return `Pro ended on ${formatDate(ends!)}. It keeps working until ${formatDate(graceEnd(ends!))}. Renew before then to keep it.`;
    default:
      return ends ? `Your shop is on Pro until ${formatDate(ends)}.` : "Your shop is on Pro, with no end date.";
  }
}

async function PlanDetails({ searchParams }: Pick<PageProps<"/app/plan">, "searchParams">) {
  const { shop } = await requireShop();
  if (shop.role !== "owner") return <p className="text-slate-500">Only the shop owner can see and change the plan.</p>;
  const [{ payment }, payments] = await Promise.all([searchParams, listPlanPayments(shop.id)]);
  const unlimited = shop.storedPlan === "pro" && !shop.planEndsAt;

  return (
    <>
      {payment === "paid" && <Alert tone="success">Payment received. Thank you!</Alert>}
      {payment === "pending" && (
        <Alert tone="success">Your payment is still being processed. Pro starts by itself once it goes through; refresh in a minute.</Alert>
      )}
      {payment === "failed" && <Alert tone="error">The payment didn&apos;t go through, so nothing changed. You can try again.</Alert>}

      <p className="text-lg font-medium">{summary(shop)}</p>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <td className="p-4" />
              <th scope="col" className="p-4 font-semibold">Free</th>
              <th scope="col" className="p-4 font-semibold text-emerald-700">Pro</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {COMPARE.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="p-4 font-normal text-slate-600">{row.label}</th>
                <td className="p-4">{row.free}</td>
                <td className="p-4 font-medium">{row.pro}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!unlimited && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="font-semibold">{shop.plan === "pro" ? "Add more time" : "Get Pro"}</h2>
            <p className="text-sm text-slate-500">
              Pay once with Mobile Money or card. Nothing is charged automatically; we remind you before it ends.
              {shop.plan === "pro" && " New time is added after the time you already have."}
            </p>
          </div>
          {paystackConfigured() ? (
            <BuyPro
              options={[
                { period: "month", label: PERIOD_LABELS.month, price: formatMoney(PRO_PRICES.month) },
                { period: "year", label: PERIOD_LABELS.year, price: formatMoney(PRO_PRICES.year), note: `Saves ${formatMoney(PRO_PRICES.month * 12 - PRO_PRICES.year)}` },
              ]}
            />
          ) : (
            <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">Paying for Pro isn&apos;t switched on yet. Please check back soon.</p>
          )}
        </section>
      )}

      {payments.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Payments</h2>
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-4">
                <span>
                  {PERIOD_LABELS[p.period]} of Pro, {formatDate(p.startsAt!)} to {formatDate(p.endsAt!)}
                </span>
                <span className="text-slate-500">
                  {formatMoney(p.amountMinor)}, paid {formatDate(p.paidAt!)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

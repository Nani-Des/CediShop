import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscountActions, DiscountForm } from "@/components/dashboard/discount-forms";
import { listDiscounts, type DiscountRow } from "@/db/discounts";
import { requireShop } from "@/lib/auth/dal";
import { dateKey } from "@/lib/booking";
import { describeDiscount } from "@/lib/discounts";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/plans";

export const metadata: Metadata = { title: "Discounts" };

export default function DiscountsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 md:p-10">
      <div>
        <h1 className="text-2xl font-bold">Discount codes</h1>
        <p className="text-slate-500">Customers type the code when they order or book. The discount comes off your items, never off delivery.</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <Discounts />
      </Suspense>
    </div>
  );
}

async function Discounts() {
  const { shop } = await requireShop();
  if (shop.role !== "owner") return <p className="text-slate-500">Only the shop owner can manage discount codes.</p>;
  const codes = await listDiscounts(shop.id);
  const now = new Date();

  return (
    <>
      <DiscountForm key={shop.id} today={dateKey(now)} />
      {codes.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {codes.map((c) => {
            const status = statusOf(c, now);
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-base font-semibold">{c.code}</span>
                    <span>{describeDiscount(c)}</span>
                    {status && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{status}</span>}
                  </p>
                  <p className="text-slate-500">{conditions(c)}</p>
                  <p className="text-slate-500">
                    Used {c.uses}
                    {c.maxUses !== null && ` of ${c.maxUses}`} time{(c.maxUses ?? c.uses) === 1 ? "" : "s"}
                    {c.givenMinor > 0 && `, ${formatMoney(c.givenMinor)} given`}
                  </p>
                </div>
                <DiscountActions id={c.id} code={c.code} isActive={c.isActive} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function statusOf(c: DiscountRow, now: Date) {
  if (!c.isActive) return "Off";
  if (c.endsAt && c.endsAt <= now) return "Expired";
  return c.maxUses !== null && c.uses >= c.maxUses ? "Used up" : null;
}

function conditions(c: DiscountRow) {
  const parts = [
    c.minSubtotalMinor > 0 && `for ${formatMoney(c.minSubtotalMinor)} or more`,
    c.oncePerCustomer && "once per customer",
    c.endsAt && `until ${formatDate(c.endsAt)}`,
  ].filter(Boolean);
  const text = parts.join(", ") || "no conditions";
  return text[0].toUpperCase() + text.slice(1);
}

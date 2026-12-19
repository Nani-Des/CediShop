import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PlanBadge, SuspendedBadge } from "@/components/admin/badges";
import { PlanControls, StatusControls } from "@/components/admin/forms";
import { getShopForAdmin } from "@/db/admin";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDateTime, formatMoney } from "@/lib/money";
import { currentPlan, formatDate, graceEnd, PERIOD_LABELS, planStage } from "@/lib/plans";
import { shopBaseUrl } from "@/lib/platform";

export const metadata: Metadata = { title: "Shop" };

const ACTIONS: Record<string, string> = { suspended: "Suspended", restored: "Reopened", plan: "Plan changed" };
const card = "space-y-4 rounded-2xl border border-slate-200 bg-white p-6";

export default function AdminShop({ params }: PageProps<"/admin/shops/[id]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
      <ShopDetails params={params} />
    </Suspense>
  );
}

async function ShopDetails({ params }: Pick<PageProps<"/admin/shops/[id]">, "params">) {
  await requireAdmin();
  const id = z.uuid().safeParse((await params).id);
  const data = id.success ? await getShopForAdmin(id.data) : null;
  if (!data) notFound();
  const { shop, people, productCount, sales, payments, events } = data;
  const plan = currentPlan(shop.plan, shop.planEndsAt);
  const stage = planStage(shop.plan, shop.planEndsAt);
  const suspended = shop.status === "suspended";
  const url = shopBaseUrl(shop);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/shops" className="text-sm text-slate-500 hover:underline">
          ← Shops
        </Link>
        <h1 className="mt-2 flex flex-wrap items-center gap-3 text-2xl font-bold">
          {shop.name} <PlanBadge plan={plan} /> {suspended && <SuspendedBadge />}
        </h1>
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm text-emerald-700 hover:underline">
          {url.replace(/^https?:\/\//, "")}
        </a>
      </div>

      <dl className="grid gap-x-8 gap-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Created" value={formatDate(shop.createdAt)} />
        <Fact label="Products" value={String(productCount)} />
        <Fact label="Orders and bookings, all time" value={`${sales.n}, worth ${formatMoney(sales.valueMinor)}`} />
        <Fact label="Commission, all time" value={formatMoney(sales.commissionMinor)} />
        <Fact label="Shop phone" value={shop.contactPhone ?? "—"} />
        <Fact label="Shop email" value={shop.contactEmail ?? "—"} />
        <Fact label="Location" value={shop.location ?? "—"} />
        <Fact label="Paid out to" value={shop.payout ? `${shop.payout.bankName}, ending ${shop.payout.accountLast4}` : "Not connected"} />
      </dl>

      <section className={card}>
        <h2 className="font-semibold">People</h2>
        {people.length === 0 ? (
          <p className="text-sm text-slate-500">Nobody is linked to this shop.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {people.map((p) => (
              <li key={p.id}>
                <span className="font-medium">{p.name ?? p.email}</span>, {p.role}
                <span className="text-slate-500">
                  {" "}
                  · {p.email}
                  {p.phone && ` · ${p.phone}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid items-start gap-6 md:grid-cols-2">
        <section className={card}>
          <div>
            <h2 className="font-semibold">Plan</h2>
            <p className="text-sm text-slate-500">
              {stage === "free" && "On Free."}
              {stage === "lapsed" && `Pro ended on ${formatDate(shop.planEndsAt!)}; now on Free.`}
              {stage === "grace" && `Pro ended on ${formatDate(shop.planEndsAt!)} and keeps working until ${formatDate(graceEnd(shop.planEndsAt!))}.`}
              {(stage === "active" || stage === "ending") && (shop.planEndsAt ? `On Pro until ${formatDate(shop.planEndsAt)}.` : "On Pro, no end date.")}
              {" Saving replaces what the shop has now, including time it paid for."}
            </p>
          </div>
          <PlanControls
            id={shop.id}
            current={plan === "free" ? "free" : shop.planEndsAt ? "until" : "unlimited"}
            until={shop.planEndsAt?.toISOString().slice(0, 10) ?? ""}
          />
        </section>

        <section className={card}>
          <div>
            <h2 className="font-semibold">{suspended ? "Suspended" : "Suspend"}</h2>
            <p className="text-sm text-slate-500">
              {suspended ? `Reason: ${shop.suspendedReason ?? "not given"}` : "Closes the shop to customers. The merchant can still log in and see their orders."}
            </p>
          </div>
          <StatusControls id={shop.id} name={shop.name} suspended={suspended} />
        </section>
      </div>

      {payments.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold">Pro payments</h2>
          <ul className="space-y-2 text-sm">
            {payments.map((p) => (
              <li key={p.id}>
                {formatDate(p.paidAt!)}: {formatMoney(p.amountMinor)} for {PERIOD_LABELS[p.period]}, until {formatDate(p.endsAt!)}
                <span className="block font-mono text-xs text-slate-500">{p.reference}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {events.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold">What admins did</h2>
          <ul className="space-y-2 text-sm">
            {events.map((e) => (
              <li key={e.id}>
                <span className="font-medium">{ACTIONS[e.action] ?? e.action}</span>
                {e.note && `: ${e.note}`}
                <span className="block text-slate-500">
                  {formatDateTime(e.createdAt)} · {e.by ?? "former admin"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}

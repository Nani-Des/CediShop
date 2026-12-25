import { randomUUID } from "node:crypto";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { pauseDomain } from "@/db/domains";
import { notifyPlan } from "@/db/notify";
import { planPayments, tenants } from "@/db/schema";
import { reportError } from "@/lib/monitoring/report";
import { initializePlatformCharge, PaystackError, verifyTransaction } from "@/lib/paystack";
import { appUrl } from "@/lib/platform";
import { paidPeriod, planReference, planStage, PRO_PRICES, type PlanPeriod } from "@/lib/plans";

/** Starts paying CediShop for Pro and returns Paystack's payment page. */
export async function startPlanPayment(tenantId: string, user: { id: string; email: string }, period: PlanPeriod): Promise<string> {
  const id = randomUUID();
  const reference = planReference(id);
  const amountMinor = PRO_PRICES[period];
  await db.insert(planPayments).values({ id, tenantId, userId: user.id, period, amountMinor, reference });
  const { authorization_url } = await initializePlatformCharge({
    email: user.email,
    amountMinor,
    reference,
    callbackUrl: appUrl("/plan-return"),
    metadata: { plan_payment_id: id, tenant_id: tenantId },
  });
  return authorization_url;
}

export type PlanPaymentResult = { status: "paid"; tenantId: string; newlyPaid: boolean } | { status: "pending" | "failed" | "unknown" };

/**
 * Asks Paystack whether a plan payment succeeded and, if so, adds the time to
 * the shop. Safe to call any number of times (return page + webhook both do);
 * the time is only added once.
 */
export async function confirmPlanPayment(reference: string): Promise<PlanPaymentResult> {
  const [row] = await db.select().from(planPayments).where(eq(planPayments.reference, reference)).limit(1);
  if (!row) return { status: "unknown" };
  if (row.paidAt) return { status: "paid", tenantId: row.tenantId, newlyPaid: false };

  const tx = await verifyTransaction(reference);
  if (tx.status !== "success") {
    return { status: ["failed", "abandoned", "reversed"].includes(tx.status) ? "failed" : "pending" };
  }
  // All of it must have come to CediShop: no shop subaccount involved.
  if (tx.amount !== row.amountMinor || tx.currency !== "GHS" || tx.subaccount?.subaccount_code) {
    await reportError("plans/mismatch", new Error(`Paystack transaction ${reference} doesn't match the plan payment: got ${tx.amount} ${tx.currency}, expected ${row.amountMinor}`));
    return { status: "failed" };
  }

  return db.transaction(async (t) => {
    // The lock queues two payments for the same shop, so both add their time.
    const [shop] = await t
      .select({ plan: tenants.plan, endsAt: tenants.planEndsAt })
      .from(tenants)
      .where(eq(tenants.id, row.tenantId))
      .for("update");
    const [again] = await t.select({ paidAt: planPayments.paidAt }).from(planPayments).where(eq(planPayments.id, row.id));
    if (again.paidAt) return { status: "paid", tenantId: row.tenantId, newlyPaid: false } as const;

    const { start, end } = paidPeriod(shop.plan, shop.endsAt, row.period);
    await t.update(planPayments).set({ paidAt: new Date(), startsAt: start, endsAt: end }).where(eq(planPayments.id, row.id));
    // Given Pro without an end date while paying: keep the better deal.
    const unlimited = shop.plan === "pro" && !shop.endsAt;
    if (!unlimited) await t.update(tenants).set({ plan: "pro", planEndsAt: end }).where(eq(tenants.id, row.tenantId));
    return { status: "paid", tenantId: row.tenantId, newlyPaid: true } as const;
  });
}

export async function listPlanPayments(tenantId: string) {
  return db
    .select()
    .from(planPayments)
    .where(and(eq(planPayments.tenantId, tenantId), isNotNull(planPayments.paidAt)))
    .orderBy(desc(planPayments.paidAt))
    .limit(50);
}

export { PaystackError };

/**
 * Daily: reminds merchants before Pro ends, when it has ended, and when the
 * grace week is over (which also takes their own domain offline). Each message
 * goes out once per end date, even if the job runs twice. Returns shops whose
 * public pages changed.
 */
export async function runPlanReminders(): Promise<{ notified: number; downgraded: { tenantId: string; domain: string | null }[] }> {
  const rows = await db
    .select({ id: tenants.id, plan: tenants.plan, endsAt: tenants.planEndsAt, notice: tenants.planNotice })
    .from(tenants)
    .where(and(eq(tenants.plan, "pro"), isNotNull(tenants.planEndsAt)));

  let notified = 0;
  const downgraded: { tenantId: string; domain: string | null }[] = [];
  for (const row of rows) {
    const stage = planStage(row.plan, row.endsAt);
    if (!row.endsAt || stage === "active" || stage === "free") continue;
    const notice = `${stage}:${row.endsAt.toISOString()}`;
    if (row.notice === notice) continue;
    try {
      // Claim it first; the end date may also have moved (a renewal) since we read it.
      const claimed = await db
        .update(tenants)
        .set({ planNotice: notice })
        .where(and(eq(tenants.id, row.id), eq(tenants.planEndsAt, row.endsAt), sql`${tenants.planNotice} is distinct from ${notice}`))
        .returning({ id: tenants.id });
      if (!claimed.length) continue;
      if (stage === "lapsed") downgraded.push({ tenantId: row.id, domain: await pauseDomain(row.id) });
      await notifyPlan(row.id, stage, row.endsAt);
      notified++;
    } catch (err) {
      await reportError("plans/reminder", err);
    }
  }
  return { notified, downgraded };
}

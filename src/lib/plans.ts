import type { Plan } from "./payments";

/** Plan rules, kept free of I/O so they're easy to test. Commission per plan lives in lib/payments.ts. */

export type PlanPeriod = "month" | "year";

/** What CediShop charges for Pro, in pesewas. */
export const PRO_PRICES: Record<PlanPeriod, number> = { month: 5_000, year: 50_000 };
export const PERIOD_LABELS: Record<PlanPeriod, string> = { month: "1 month", year: "1 year" };
export const isPlanPeriod = (v: unknown): v is PlanPeriod => v === "month" || v === "year";

/** Pro keeps working this long after it ends, so a late renewal doesn't break a shop. */
export const GRACE_DAYS = 7;
/** When merchants start seeing (and getting) reminders. */
export const REMIND_DAYS = 7;
const DAY_MS = 86_400_000;

/** Helpers a shop may have besides its owner. */
export const STAFF_LIMITS: Record<Plan, number> = { free: 1, pro: 10 };

/**
 * The plan a shop is really on. `tenants.plan` stays "pro" after the paid time
 * runs out, so always go through this (or `currentPlanSql`) instead of reading it.
 * No end date means Pro was given without a limit.
 */
export function currentPlan(plan: Plan, endsAt: Date | null, now = new Date()): Plan {
  if (plan !== "pro") return "free";
  return !endsAt || endsAt.getTime() + GRACE_DAYS * DAY_MS > now.getTime() ? "pro" : "free";
}

export type PlanStage = "free" | "active" | "ending" | "grace" | "lapsed";

/** Same facts, as the merchant should hear them. `plan` is the stored plan. */
export function planStage(plan: Plan, endsAt: Date | null, now = new Date()): PlanStage {
  if (plan !== "pro") return "free";
  if (!endsAt) return "active";
  if (currentPlan(plan, endsAt, now) === "free") return "lapsed";
  const left = endsAt.getTime() - now.getTime();
  return left <= 0 ? "grace" : left <= REMIND_DAYS * DAY_MS ? "ending" : "active";
}

export const graceEnd = (endsAt: Date) => new Date(endsAt.getTime() + GRACE_DAYS * DAY_MS);

/** Adds calendar months; 31 January + 1 month is the last day of February. */
export function addMonths(date: Date, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/** The time a payment buys. Renewing early or within the grace week continues from the old end date. */
export function paidPeriod(plan: Plan, endsAt: Date | null, period: PlanPeriod, now = new Date()) {
  const start = endsAt && currentPlan(plan, endsAt, now) === "pro" ? endsAt : now;
  return { start, end: addMonths(start, period === "year" ? 12 : 1) };
}

/*
 * Paystack references for plan payments: csplan-<payment id without dashes>.
 * Order payments start with "cs-", so the webhook can tell them apart.
 */
const REFERENCE = /^csplan-[0-9a-f]{32}$/;
export const planReference = (paymentId: string) => `csplan-${paymentId.replace(/-/g, "")}`;
export const isPlanReference = (reference: string) => REFERENCE.test(reference);

export function formatDate(d: Date) {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

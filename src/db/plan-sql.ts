import { sql } from "drizzle-orm";
import { tenants } from "@/db/schema";
import type { Plan } from "@/lib/payments";
import { GRACE_DAYS } from "@/lib/plans";

/** `currentPlan()` (lib/plans.ts) as a column: the plan a shop is really on right now. */
export const currentPlanSql = sql<Plan>`case when ${tenants.plan} = 'pro' and (${tenants.planEndsAt} is null or ${tenants.planEndsAt} + make_interval(days => ${GRACE_DAYS}) > now()) then 'pro' else 'free' end`;

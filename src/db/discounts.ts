import { and, count, desc, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { discountCodes, orders } from "@/db/schema";
import { discountFor, normalizeCode, type DiscountRule } from "@/lib/discounts";
import { formatMoney } from "@/lib/money";
import type { DiscountInput } from "@/lib/validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Uses are counted from orders rather than kept in a counter, so a cancelled,
 * refunded or never-paid order gives its use back by itself.
 */
const usedBy = (id: string) => and(eq(orders.discountCodeId, id), notInArray(orders.status, ["cancelled", "refunded"]));

/**
 * Checks a code a customer typed. At checkout call it inside the transaction
 * that holds the shop's row lock (openOrder), so the last use can't be taken
 * twice. Without a phone (the "Apply" button) the once-per-customer rule waits
 * until the order is placed.
 */
export async function checkDiscount(
  ex: typeof db | Tx,
  tenantId: string,
  input: string,
  subtotalMinor: number,
  phone?: string,
): Promise<{ error: string } | { id: string; rule: DiscountRule; discountMinor: number }> {
  const code = normalizeCode(input);
  const [row] = await ex
    .select()
    .from(discountCodes)
    .where(and(eq(discountCodes.tenantId, tenantId), eq(discountCodes.code, code)))
    .limit(1);
  if (!row || !row.isActive) return { error: "This code doesn't work. Check the spelling." };
  if (row.endsAt && row.endsAt <= new Date()) return { error: "This code has expired." };
  if (subtotalMinor < row.minSubtotalMinor) return { error: `Spend ${formatMoney(row.minSubtotalMinor)} or more to use this code.` };
  if (row.maxUses !== null) {
    const [used] = await ex.select({ n: count() }).from(orders).where(usedBy(row.id));
    if (used.n >= row.maxUses) return { error: "This code has been used up." };
  }
  if (phone && row.oncePerCustomer) {
    const [used] = await ex.select({ n: count() }).from(orders).where(and(usedBy(row.id), eq(orders.customerPhone, phone)));
    if (used.n > 0) return { error: "You've already used this code." };
  }
  const rule = { code: row.code, kind: row.kind, value: row.value, minSubtotalMinor: row.minSubtotalMinor };
  return { id: row.id, rule, discountMinor: discountFor(rule, subtotalMinor) };
}

// ─── Dashboard ──────────────────────────────────────────────────────────────

export async function listDiscounts(tenantId: string) {
  const counted = sql`o.discount_code_id = ${discountCodes}.id and o.status not in ('cancelled', 'refunded')`;
  return db
    .select({
      id: discountCodes.id,
      code: discountCodes.code,
      kind: discountCodes.kind,
      value: discountCodes.value,
      minSubtotalMinor: discountCodes.minSubtotalMinor,
      maxUses: discountCodes.maxUses,
      oncePerCustomer: discountCodes.oncePerCustomer,
      endsAt: discountCodes.endsAt,
      isActive: discountCodes.isActive,
      uses: sql<number>`(select count(*)::int from ${orders} o where ${counted})`,
      givenMinor: sql<number>`(select coalesce(sum(o.discount_minor), 0)::float8 from ${orders} o where ${counted})`,
    })
    .from(discountCodes)
    .where(eq(discountCodes.tenantId, tenantId))
    .orderBy(desc(discountCodes.createdAt));
}

export type DiscountRow = Awaited<ReturnType<typeof listDiscounts>>[number];

/** False when the shop already has this code. */
export async function createDiscount(tenantId: string, input: DiscountInput) {
  try {
    await db.insert(discountCodes).values({ tenantId, ...input });
    return true;
  } catch (err) {
    if (isUniqueViolation(err)) return false;
    throw err;
  }
}

const own = (tenantId: string, id: string) => and(eq(discountCodes.id, id), eq(discountCodes.tenantId, tenantId));

export async function setDiscountActive(tenantId: string, id: string, isActive: boolean) {
  await db.update(discountCodes).set({ isActive }).where(own(tenantId, id));
}

/** Orders that used it keep their discount and the code's name. */
export async function deleteDiscount(tenantId: string, id: string) {
  await db.delete(discountCodes).where(own(tenantId, id));
}

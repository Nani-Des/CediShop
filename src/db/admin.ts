import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { escapeLike } from "@/db/like";
import { currentPlanSql } from "@/db/plan-sql";
import { adminEvents, memberships, orders, planPayments, products, tenants, users } from "@/db/schema";

/**
 * Platform-wide data for the admin area. This is the one place that reads
 * across shops, so it must only be used behind `requireAdmin()`.
 */

export const DAYS = 30;
const recent = sql`now() - make_interval(days => ${DAYS})`;

/** Orders that count as sales: not cancelled or refunded, and not still waiting for online payment. */
const isSale = sql`${orders.status} not in ('cancelled', 'refunded') and ${orders.paymentStatus} <> 'awaiting'`;

export async function getPlatformStats() {
  const [[shops], [sales], [plans]] = await Promise.all([
    db
      .select({
        total: count(),
        suspended: sql<number>`(count(*) filter (where ${tenants.status} = 'suspended'))::int`,
        pro: sql<number>`(count(*) filter (where (${currentPlanSql}) = 'pro'))::int`,
        fresh: sql<number>`(count(*) filter (where ${tenants.createdAt} > ${recent}))::int`,
      })
      .from(tenants),
    db
      .select({
        orders: sql<number>`(count(*) filter (where ${isSale}))::int`,
        valueMinor: sql<number>`coalesce(sum(${orders.totalMinor}) filter (where ${isSale}), 0)::float8`,
        onlineMinor: sql<number>`coalesce(sum(${orders.totalMinor}) filter (where ${isSale} and ${orders.paymentStatus} = 'paid'), 0)::float8`,
        commissionMinor: sql<number>`coalesce(sum(${orders.platformFeeMinor}) filter (where ${isSale} and ${orders.paymentStatus} = 'paid'), 0)::float8`,
      })
      .from(orders)
      .where(sql`${orders.createdAt} > ${recent}`),
    db
      .select({ valueMinor: sql<number>`coalesce(sum(${planPayments.amountMinor}), 0)::float8` })
      .from(planPayments)
      .where(sql`${planPayments.paidAt} > ${recent}`),
  ]);
  return { shops, sales, plans };
}

export type ShopFilter = "all" | "pro" | "free" | "suspended";
export const SHOP_FILTERS: ShopFilter[] = ["all", "pro", "free", "suspended"];
const PAGE_SIZE = 50;

export async function listShops({ q, filter, page }: { q: string; filter: ShopFilter; page: number }) {
  const term = `%${escapeLike(q)}%`;
  const rows = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      status: tenants.status,
      plan: currentPlanSql,
      createdAt: tenants.createdAt,
      ownerEmail: users.email,
      orderCount: sql<number>`(select count(*)::int from ${orders} o where o.tenant_id = ${tenants}.id)`,
    })
    .from(tenants)
    .leftJoin(memberships, and(eq(memberships.tenantId, tenants.id), eq(memberships.role, "owner")))
    .leftJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        q ? or(ilike(tenants.name, term), ilike(tenants.slug, term), ilike(users.email, term), ilike(tenants.contactPhone, term)) : undefined,
        filter === "suspended" ? eq(tenants.status, "suspended") : undefined,
        filter === "pro" || filter === "free" ? sql`(${currentPlanSql}) = ${filter}` : undefined,
      ),
    )
    .orderBy(desc(tenants.createdAt), desc(tenants.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { shops: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}

export async function getShopForAdmin(id: string) {
  const [shop] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!shop) return null;
  const [people, [productCount], [sales], payments, events] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, role: memberships.role })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.tenantId, id))
      .orderBy(memberships.role, memberships.createdAt),
    db.select({ n: count() }).from(products).where(eq(products.tenantId, id)),
    db
      .select({
        n: count(),
        valueMinor: sql<number>`coalesce(sum(${orders.totalMinor}), 0)::float8`,
        commissionMinor: sql<number>`coalesce(sum(${orders.platformFeeMinor}) filter (where ${orders.paymentStatus} = 'paid'), 0)::float8`,
      })
      .from(orders)
      .where(and(eq(orders.tenantId, id), isSale)),
    db
      .select()
      .from(planPayments)
      .where(and(eq(planPayments.tenantId, id), sql`${planPayments.paidAt} is not null`))
      .orderBy(desc(planPayments.paidAt))
      .limit(20),
    db
      .select({ id: adminEvents.id, action: adminEvents.action, note: adminEvents.note, createdAt: adminEvents.createdAt, by: users.email })
      .from(adminEvents)
      .leftJoin(users, eq(users.id, adminEvents.adminId))
      .where(eq(adminEvents.tenantId, id))
      .orderBy(desc(adminEvents.createdAt))
      .limit(50),
  ]);
  return { shop, people, productCount: productCount.n, sales, payments, events };
}

type ShopChange = Partial<Pick<typeof tenants.$inferInsert, "status" | "suspendedReason" | "plan" | "planEndsAt">>;

/** Changes a shop and writes down who did it, together or not at all. */
export async function changeShop(adminId: string, tenantId: string, change: ShopChange, action: string, note: string | null) {
  return db.transaction(async (tx) => {
    const [shop] = await tx
      .update(tenants)
      .set(change)
      .where(eq(tenants.id, tenantId))
      .returning({ id: tenants.id, slug: tenants.slug, customDomain: tenants.customDomain });
    if (shop) await tx.insert(adminEvents).values({ adminId, tenantId, action, note });
    return shop ?? null;
  });
}

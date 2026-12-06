import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { memberships, tenants, tenantThemes } from "@/db/schema";
import { getSession } from "./session";

/**
 * Data Access Layer for the merchant dashboard. Every dashboard page and
 * Server Action goes through these helpers, so authorisation lives in one place.
 */

export const requireUser = cache(async () => {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
});

export const getMerchantShops = cache(async (userId: string) => {
  return db
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      tagline: tenants.tagline,
      description: tenants.description,
      category: tenants.category,
      contactPhone: tenants.contactPhone,
      whatsapp: tenants.whatsapp,
      location: tenants.location,
      status: tenants.status,
      plan: tenants.plan,
      role: memberships.role,
      theme: {
        palette: tenantThemes.palette,
        colors: tenantThemes.colors,
        font: tenantThemes.font,
      },
    })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .leftJoin(tenantThemes, eq(tenantThemes.tenantId, tenants.id))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(tenants.createdAt));
});

export type MerchantShop = Awaited<ReturnType<typeof getMerchantShops>>[number];

/**
 * The signed-in merchant plus the shop they're currently managing.
 * Redirects to /login or /new-shop when either is missing.
 */
export const requireShop = cache(async () => {
  const session = await requireUser();
  const shops = await getMerchantShops(session.user.id);
  if (shops.length === 0) redirect("/new-shop");
  const shop = shops.find((s) => s.id === session.activeTenantId) ?? shops[0];
  return { session, shop, shops };
});

/** For actions that only the shop owner may perform (settings, payouts, staff). */
export async function requireOwner() {
  const ctx = await requireShop();
  if (ctx.shop.role !== "owner") throw new Error("Only the shop owner can do this.");
  return ctx;
}

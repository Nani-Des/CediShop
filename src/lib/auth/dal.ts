import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/db";
import { currentPlanSql } from "@/db/plan-sql";
import { memberships, tenants, tenantThemes, users } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Data Access Layer for the merchant dashboard. Every dashboard page and
 * Server Action goes through these helpers, so authorisation lives in one place.
 *
 * Identity comes from Supabase Auth (a verified JWT); everything else
 * (profile, shops, roles) comes from our own tables via Drizzle.
 */

/** Cookie remembering which shop the dashboard is showing. Always re-checked against memberships. */
export const ACTIVE_SHOP_COOKIE = "cs_shop";

/** The signed-in merchant, or null. Memoised per request. */
export const getCurrentUser = cache(async () => {
  // Auth checks always run per request. Tell Next.js first: creating the
  // Supabase client already reads the clock (token expiry).
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return null;

  const [profile] = await db
    .select({ id: users.id, email: users.email, name: users.name, phone: users.phone, isAdmin: users.isAdmin })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  // The signup trigger creates the profile; fall back to the token if it's missing.
  return {
    ...(profile ?? { id: userId, email: String(data.claims.email ?? ""), name: null, phone: null, isAdmin: false }),
    /** This login included a code from an authenticator app (only asked of admins). */
    twoStep: data.claims.aal === "aal2",
  };
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export const requireUser = cache(async () => {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
});

export const getMerchantShops = cache(async (userId: string) => {
  return db
    .select({
      id: tenants.id,
      slug: tenants.slug,
      customDomain: tenants.customDomain,
      name: tenants.name,
      tagline: tenants.tagline,
      description: tenants.description,
      category: tenants.category,
      contactPhone: tenants.contactPhone,
      whatsapp: tenants.whatsapp,
      whatsappOrders: tenants.whatsappOrders,
      location: tenants.location,
      fulfillment: tenants.fulfillment,
      booking: tenants.booking,
      payments: tenants.payments,
      payout: tenants.payout,
      paystackSubaccountCode: tenants.paystackSubaccountCode,
      contactEmail: tenants.contactEmail,
      status: tenants.status,
      suspendedReason: tenants.suspendedReason,
      /** The plan the shop is really on (see lib/plans.ts). */
      plan: currentPlanSql,
      /** The plan as stored, only for telling the merchant about its end date. */
      storedPlan: tenants.plan,
      planEndsAt: tenants.planEndsAt,
      role: memberships.role,
      theme: {
        palette: tenantThemes.palette,
        colors: tenantThemes.colors,
        font: tenantThemes.font,
        logoUrl: tenantThemes.logoUrl,
        bannerUrl: tenantThemes.bannerUrl,
        template: tenantThemes.template,
        sections: tenantThemes.sections,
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
  const user = await requireUser();
  const shops = await getMerchantShops(user.id);
  if (shops.length === 0) redirect("/new-shop");
  const activeId = (await cookies()).get(ACTIVE_SHOP_COOKIE)?.value;
  // The cookie is only a preference: it must match a shop this user belongs to.
  const shop = shops.find((s) => s.id === activeId) ?? shops[0];
  return { user, shop, shops };
});

/** An admin who has only given their password so far. Just for the two-step page. */
export const requireAdminPassword = cache(async () => {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/login?error=not-admin");
  return user;
});

/** Every admin page and action starts here. Reads the database each time, so revoking takes effect at once. */
export const requireAdmin = cache(async () => {
  const user = await requireAdminPassword();
  if (!user.twoStep) redirect("/two-step");
  return user;
});

/** For actions that only the shop owner may perform (settings, payouts, staff). */
export async function requireOwner() {
  const ctx = await requireShop();
  if (ctx.shop.role !== "owner") throw new Error("Only the shop owner can do this.");
  return ctx;
}

/** Call from Server Actions only. */
export async function setActiveShop(tenantId: string) {
  (await cookies()).set(ACTIVE_SHOP_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

"use server";

import { and, eq } from "drizzle-orm";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { tenantTag } from "@/db/queries/storefront";
import { memberships, tenants, tenantThemes, users } from "@/db/schema";
import { requireOwner, requireUser } from "@/lib/auth/dal";
import { DUMMY_HASH, hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, setActiveTenant } from "@/lib/auth/session";
import { isValidSlug } from "@/lib/platform";
import { buildThemeColors, DEFAULT_SECTIONS, type PaletteName } from "@/lib/theme";
import { z } from "zod";
import { formValues, loginSchema, newShopSchema, shopSchema, signupSchema, type FormState } from "@/lib/validation";

// ─── Auth ───────────────────────────────────────────────────────────────────

export async function signup(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["password"]);
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const { name, email, phone, password } = parsed.data;
  let userId: string;
  try {
    const [user] = await db
      .insert(users)
      .values({ name, email, phone, passwordHash: await hashPassword(password) })
      .returning({ id: users.id });
    userId = user.id;
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { fieldErrors: { email: ["An account with this email already exists — log in instead."] }, values };
    }
    throw err;
  }

  await createSession(userId);
  redirect("/new-shop");
}

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["password"]);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);

  // Always run the hash check so response time doesn't reveal which emails exist.
  const valid = await verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) return { error: "Wrong email or password.", values };

  await createSession(user.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

// ─── Shops ──────────────────────────────────────────────────────────────────

export async function checkSlugAvailability(slug: string): Promise<{ available: boolean; reason?: string }> {
  await requireUser();
  const s = slug.trim().toLowerCase();
  if (!isValidSlug(s)) return { available: false, reason: "invalid" };
  const [taken] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, s)).limit(1);
  return taken ? { available: false, reason: "taken" } : { available: true };
}

export async function createShop(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireUser();
  const values = formValues(formData);
  const parsed = newShopSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const { palette, primaryColor, font, ...shop } = parsed.data;
  let tenantId: string;
  try {
    tenantId = await db.transaction(async (tx) => {
      const [tenant] = await tx.insert(tenants).values(shop).returning({ id: tenants.id });
      await tx.insert(tenantThemes).values({
        tenantId: tenant.id,
        palette,
        font,
        colors: buildThemeColors(palette as PaletteName, primaryColor),
        sections: DEFAULT_SECTIONS,
      });
      await tx.insert(memberships).values({ userId: session.user.id, tenantId: tenant.id, role: "owner" });
      return tenant.id;
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { fieldErrors: { slug: ["That web address was just taken — try another."] }, values };
    }
    throw err;
  }

  await setActiveTenant(session.sessionId, tenantId);
  redirect("/?welcome=1");
}

export async function updateShop(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const values = formValues(formData);
  const parsed = shopSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const { palette, primaryColor, font, ...details } = parsed.data;
  await db.transaction(async (tx) => {
    await tx.update(tenants).set(details).where(eq(tenants.id, shop.id));
    await tx
      .insert(tenantThemes)
      .values({ tenantId: shop.id, palette, font, colors: buildThemeColors(palette as PaletteName, primaryColor) })
      .onConflictDoUpdate({
        target: tenantThemes.tenantId,
        set: { palette, font, colors: buildThemeColors(palette as PaletteName, primaryColor) },
      });
  });

  // Purge the storefront cache so the shop sees its changes immediately.
  updateTag(tenantTag(shop.id));
  return { ok: true, message: "Saved — your shop is updated.", values };
}

export async function switchShop(formData: FormData) {
  const session = await requireUser();
  const tenantId = String(formData.get("tenantId"));
  // Only switch to a shop this user is actually a member of.
  const [member] = await db
    .select({ tenantId: memberships.tenantId })
    .from(memberships)
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.tenantId, tenantId)))
    .limit(1);
  if (member) await setActiveTenant(session.sessionId, member.tenantId);
  redirect("/");
}

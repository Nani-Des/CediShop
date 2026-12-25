"use server";

import { and, eq } from "drizzle-orm";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { tenantTag } from "@/db/queries/storefront";
import { anyOverLimit, clientIp, overLimit, TOO_MANY } from "@/db/rate-limit";
import { memberships, tenants, tenantThemes } from "@/db/schema";
import { getMerchantShops, requireOwner, requireUser, setActiveShop } from "@/lib/auth/dal";
import { takeNextPath } from "@/lib/auth/next-path";
import { appUrl, isValidSlug } from "@/lib/platform";
import { isOAuthProviderEnabled } from "@/lib/supabase/providers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildThemeColors, DEFAULT_SECTIONS, type PaletteName } from "@/lib/theme";
import {
  bookingSettingsSchema,
  emailSchema,
  formValues,
  fulfillmentSchema,
  loginSchema,
  newPasswordSchema,
  newShopSchema,
  shopSchema,
  signupSchema,
  type FormState,
} from "@/lib/validation";

const fieldErrors = (error: z.ZodError) => z.flattenError(error).fieldErrors as FormState["fieldErrors"];

// ─── Auth (Supabase) ────────────────────────────────────────────────────────

export async function signup(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["password"]);
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const { name, email, phone, password } = parsed.data;
  if (await overLimit("signupIp", await clientIp())) return { error: TOO_MANY, values };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Read by the database trigger that creates the merchant profile.
      data: { name, phone },
      emailRedirectTo: appUrl("/auth/callback?next=/new-shop"),
    },
  });

  if (error) {
    if (error.code === "user_already_exists") {
      return { fieldErrors: { email: ["An account with this email already exists — log in instead."] }, values };
    }
    if (error.code === "weak_password") return { fieldErrors: { password: [error.message] }, values };
    if (error.code === "over_email_send_rate_limit") {
      return { error: "Too many sign-ups right now. Please try again in a few minutes.", values };
    }
    return { error: error.message, values };
  }

  // "Confirm email" off → logged in immediately. On → they must click the email link first.
  if (data.session) redirect((await takeNextPath()) ?? "/new-shop");
  redirect(`/check-email?email=${encodeURIComponent(email)}`);
}

async function tooManyLogins(email: string) {
  const ip = await clientIp();
  return anyOverLimit(["loginIp", ip], ["loginEmailIp", `${email} ${ip}`], ["loginEmail", email]);
}

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["password"]);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  if (await tooManyLogins(parsed.data.email)) return { error: TOO_MANY, values };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Please confirm your email first — check your inbox for the link we sent.", values };
    }
    if (error.code === "invalid_credentials") return { error: "Wrong email or password.", values };
    return { error: error.message, values };
  }
  redirect((await takeNextPath()) ?? "/");
}

/**
 * Starts "Continue with Google". Supabase returns Google's consent-screen URL;
 * after the merchant approves, Google → Supabase → /auth/callback, which
 * exchanges the code for a session. New merchants then land on /new-shop
 * (requireShop redirects there when they have no shop yet).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- signature required by useActionState
export async function signInWithGoogle(_prev: FormState): Promise<FormState> {
  if (!(await isOAuthProviderEnabled("google"))) {
    return { error: "Google sign-in isn't switched on yet. Please use email and password for now." };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: appUrl("/auth/callback?next=/"),
      // Always show the account picker — students often share devices.
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) return { error: "Couldn't start Google sign-in. Please try again." };
  redirect(data.url);
}

export async function logout() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const parsed = emailSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  if (await overLimit("resetEmail", parsed.data.email)) return { error: TOO_MANY, values };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: appUrl("/auth/callback?next=/reset-password"),
  });
  if (error?.code === "over_email_send_rate_limit") {
    return { error: "Too many requests. Please wait a few minutes and try again.", values };
  }
  // Same answer whether or not the account exists, so emails can't be probed.
  return { ok: true, message: "If that email has an account, a reset link is on its way.", values };
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: ["Choose a different password from your current one."] } };
    if (error.code === "insufficient_aal") {
      return { error: "This is an admin account with two-step login. Run `npm run admin -- reset-2fa <email>`, then change the password." };
    }
    return { error: error.message };
  }
  redirect("/?password=updated");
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
  const user = await requireUser();
  const values = formValues(formData);
  const parsed = newShopSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  // Otherwise a suspended merchant could carry on under a new name.
  const mine = await getMerchantShops(user.id);
  if (mine.some((s) => s.role === "owner" && s.status === "suspended")) {
    return { error: "One of your shops is suspended, so you can't open another one. Please contact CediShop.", values };
  }

  const { palette, primaryColor, font, ...shop } = parsed.data;
  let tenantId: string;
  try {
    tenantId = await db.transaction(async (tx) => {
      const [tenant] = await tx
        .insert(tenants)
        .values({ ...shop, contactEmail: user.email })
        .returning({ id: tenants.id });
      await tx.insert(tenantThemes).values({
        tenantId: tenant.id,
        palette,
        font,
        colors: buildThemeColors(palette as PaletteName, primaryColor),
        sections: DEFAULT_SECTIONS,
      });
      await tx.insert(memberships).values({ userId: user.id, tenantId: tenant.id, role: "owner" });
      return tenant.id;
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { fieldErrors: { slug: ["That web address was just taken — try another."] }, values };
    }
    throw err;
  }

  await setActiveShop(tenantId);
  redirect("/?welcome=1");
}

export async function updateShop(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const values = formValues(formData);
  const parsed = shopSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const { palette, primaryColor, font, ...details } = parsed.data;
  const colors = buildThemeColors(palette as PaletteName, primaryColor);
  await db.transaction(async (tx) => {
    await tx.update(tenants).set(details).where(eq(tenants.id, shop.id));
    await tx
      .insert(tenantThemes)
      .values({ tenantId: shop.id, palette, font, colors })
      .onConflictDoUpdate({ target: tenantThemes.tenantId, set: { palette, font, colors } });
  });

  // Purge the storefront cache so the shop sees its changes immediately.
  updateTag(tenantTag(shop.id));
  return { ok: true, message: "Saved — your shop is updated.", values };
}

export async function switchShop(formData: FormData) {
  const user = await requireUser();
  const tenantId = String(formData.get("tenantId"));
  // Only switch to a shop this user is actually a member of.
  const [member] = await db
    .select({ tenantId: memberships.tenantId })
    .from(memberships)
    .where(and(eq(memberships.userId, user.id), eq(memberships.tenantId, tenantId)))
    .limit(1);
  if (member) await setActiveShop(member.tenantId);
  redirect("/");
}

/** Settings → Delivery & pickup. */
export async function updateFulfillment(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const values = formValues(formData);
  const parsed = fulfillmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  await db.update(tenants).set({ fulfillment: parsed.data }).where(eq(tenants.id, shop.id));
  updateTag(tenantTag(shop.id));
  return { ok: true, message: "Saved — checkout shows these options now.", values };
}

/** Settings → WhatsApp orders. */
export async function updateWhatsappOrders(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const whatsappOrders = formData.get("whatsappOrders") === "on";
  await db.update(tenants).set({ whatsappOrders }).where(eq(tenants.id, shop.id));
  updateTag(tenantTag(shop.id));
  return { ok: true, message: whatsappOrders ? "Saved. The button is on." : "Saved. The button is hidden." };
}

export async function updateBookingSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const parsed = bookingSettingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  await db.update(tenants).set({ booking: parsed.data }).where(eq(tenants.id, shop.id));
  updateTag(tenantTag(shop.id));
  return { ok: true, message: "Saved — customers see these times now." };
}

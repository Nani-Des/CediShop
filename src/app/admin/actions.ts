"use server";

import { eq } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { changeShop } from "@/db/admin";
import { pauseDomain } from "@/db/domains";
import { notifyStatus } from "@/db/notify";
import { siteTag, tenantTag } from "@/db/queries/storefront";
import { anyOverLimit, clientIp, overLimit, TOO_MANY } from "@/db/rate-limit";
import { users } from "@/db/schema";
import { requireAdmin, requireAdminPassword } from "@/lib/auth/dal";
import { formatDate } from "@/lib/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formValues, loginSchema, type FormState } from "@/lib/validation";

export async function adminLogin(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["password"]);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter your email and password.", values };

  const { email } = parsed.data;
  const ip = await clientIp();
  if (await anyOverLimit(["loginIp", ip], ["loginEmailIp", `${email} ${ip}`], ["loginEmail", email])) return { error: TOO_MANY, values };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.code === "invalid_credentials" ? "Wrong email or password." : error.message, values };

  const [user] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, data.user.id)).limit(1);
  if (!user?.isAdmin) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "This account isn't an admin.", values };
  }
  redirect("/two-step");
}

export type TwoStepSetupState = { error?: string; qr?: string; secret?: string };

/** First login: makes the secret to put in an authenticator app. It counts once a code from the app is confirmed. */
export async function startTwoStep(): Promise<TwoStepSetupState> {
  await requireAdminPassword();
  const supabase = await createSupabaseServerClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { error: listError.message };
  // Already set up: only a code gets you in (Supabase refuses a second app here too).
  if (factors.totp.length) redirect("/two-step");
  // Left over from a setup that was never finished.
  for (const f of factors.all) await supabase.auth.mfa.unenroll({ factorId: f.id });

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "CediShop Admin" });
  if (error) return { error: error.message };
  const svg = data.totp.qr_code.replace(/^data:image\/svg\+xml;[^,]*,/, "");
  return { qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, secret: data.totp.secret };
}

/** Checks a code, both to finish the setup and at every later login. */
export async function confirmTwoStep(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdminPassword();
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { fieldErrors: { code: ["Type the 6 digits from the app"] } };
  if (await overLimit("twoStep", admin.id)) return { error: TOO_MANY };

  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp[0] ?? factors?.all.find((f) => f.factor_type === "totp");
  if (!factor) return { error: "Set up your authenticator app first." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) return { fieldErrors: { code: ["That code isn't right. Use the newest one from the app."] } };
  redirect("/");
}

export async function adminLogout() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

type ChangedShop = NonNullable<Awaited<ReturnType<typeof changeShop>>>;

/** Drops the shop's cached pages, including a remembered "no such shop" at its addresses. */
function dropCachedPages(shop: ChangedShop, extraDomain?: string | null) {
  updateTag(tenantTag(shop.id));
  for (const site of [shop.slug, shop.customDomain, extraDomain]) if (site) updateTag(siteTag(site));
  refresh();
}

const NOT_FOUND: FormState = { error: "That shop no longer exists." };

export async function suspendShop(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  const reason = String(formData.get("reason") ?? "").trim();
  const values = { reason };
  if (!id.success) return NOT_FOUND;
  if (reason.length < 3) return { fieldErrors: { reason: ["Give a reason. The merchant sees it."] }, values };
  if (reason.length > 200) return { fieldErrors: { reason: ["Keep it under 200 characters"] }, values };

  const shop = await changeShop(admin.id, id.data, { status: "suspended", suspendedReason: reason }, "suspended", reason);
  if (!shop) return NOT_FOUND;
  after(() => notifyStatus(shop.id, true, reason));
  dropCachedPages(shop);
  return { ok: true };
}

export async function restoreShop(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return NOT_FOUND;
  const shop = await changeShop(admin.id, id.data, { status: "active", suspendedReason: null }, "restored", null);
  if (!shop) return NOT_FOUND;
  after(() => notifyStatus(shop.id, false, null));
  dropCachedPages(shop);
  return { ok: true };
}

/** Gives a shop Pro (until a date, or with no end) or puts it on Free, whatever it paid for. */
export async function setShopPlan(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  const choice = formData.get("choice");
  if (!id.success) return NOT_FOUND;

  let change: { plan: "free" | "pro"; planEndsAt: Date | null };
  let note: string;
  if (choice === "free") {
    change = { plan: "free", planEndsAt: null };
    note = "Free";
  } else if (choice === "unlimited") {
    change = { plan: "pro", planEndsAt: null };
    note = "Pro, no end date";
  } else {
    const date = z.iso.date().safeParse(formData.get("until"));
    const endsAt = date.success ? new Date(`${date.data}T23:59:59Z`) : null;
    if (!endsAt || endsAt.getTime() <= Date.now()) return { fieldErrors: { until: ["Choose a date in the future"] } };
    change = { plan: "pro", planEndsAt: endsAt };
    note = `Pro until ${formatDate(endsAt)}`;
  }

  const shop = await changeShop(admin.id, id.data, change, "plan", note);
  if (!shop) return NOT_FOUND;
  // Their own domain is part of Pro. changeShop returned the address it still has.
  if (change.plan === "free") await pauseDomain(shop.id);
  dropCachedPages(shop);
  return { ok: true, message: `Saved: ${note}.` };
}

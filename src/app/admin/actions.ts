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
import { users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDate } from "@/lib/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formValues, loginSchema, type FormState } from "@/lib/validation";

export async function adminLogin(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["password"]);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter your email and password.", values };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.code === "invalid_credentials" ? "Wrong email or password." : error.message, values };

  const [user] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, data.user.id)).limit(1);
  if (!user?.isAdmin) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "This account isn't an admin.", values };
  }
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

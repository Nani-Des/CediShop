"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { notifyStaffInvite } from "@/db/notify";
import { overLimit, TOO_MANY } from "@/db/rate-limit";
import { acceptInvite, cancelInvite, createInvite, removeStaff } from "@/db/staff";
import { requireOwner, requireUser, setActiveShop } from "@/lib/auth/dal";
import { rememberNextPath, takeNextPath } from "@/lib/auth/next-path";
import { emailConfigured } from "@/lib/email";
import { appUrl } from "@/lib/platform";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { emailSchema, type FormState } from "@/lib/validation";

/** `link` is shown to the owner once, so they can send it themselves (WhatsApp, SMS). */
export type InviteState = FormState & { link?: string };

export async function inviteStaff(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { shop, user } = await requireOwner();
  const values = { email: String(formData.get("email") ?? "").slice(0, 200) };
  const parsed = emailSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: { email: ["Enter a valid email"] }, values };

  const { email } = parsed.data;
  if (await overLimit("inviteShop", shop.id)) return { error: TOO_MANY, values };
  const result = await createInvite(shop.id, shop.plan, user.id, email);
  if ("error" in result) return { error: result.error, values };

  const link = appUrl(`/invite/${result.token}`);
  after(() => notifyStaffInvite(shop.id, shop.name, email, link));
  refresh();
  return {
    ok: true,
    link,
    message: emailConfigured() ? `We're emailing the invite to ${email}. You can also send them this link:` : `Send this link to ${email}:`,
  };
}

export async function cancelStaffInvite(formData: FormData) {
  const { shop } = await requireOwner();
  const id = z.uuid().safeParse(formData.get("id"));
  if (id.success) await cancelInvite(shop.id, id.data);
  refresh();
}

export async function removeStaffMember(formData: FormData) {
  const { shop } = await requireOwner();
  const id = z.uuid().safeParse(formData.get("userId"));
  if (id.success) await removeStaff(shop.id, id.data);
  refresh();
}

// ─── The invited person ─────────────────────────────────────────────────────

export async function acceptStaffInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const result = await acceptInvite(String(formData.get("token") ?? ""), user);
  if ("error" in result) return { error: result.error };
  await takeNextPath(); // done with it
  await setActiveShop(result.tenantId);
  redirect("/");
}

/** Log in or sign up first, then come back to the invite. Also switches from a wrong account. */
export async function signInForInvite(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (/^[\w-]{10,100}$/.test(token)) await rememberNextPath(`/invite/${token}`);
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(formData.get("to") === "signup" ? "/signup" : "/login");
}

import { createClient } from "@supabase/supabase-js";

/**
 * Supabase admin client for scripts (seeding, tests). Uses the SECRET key,
 * which bypasses all security — never import this from app code and never
 * expose SUPABASE_SECRET_KEY to the browser.
 */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}

/** Creates a confirmed auth user (or updates the password if they exist). Returns the user id. */
export async function upsertConfirmedUser(
  admin: NonNullable<ReturnType<typeof supabaseAdmin>>,
  { email, password, name, phone }: { email: string; password: string; name: string; phone: string },
) {
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, phone },
  });
  if (created.data.user) return created.data.user.id;

  if (created.error?.code !== "email_exists") throw created.error;
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const existing = data.users.find((u) => u.email === email);
  if (!existing) throw new Error(`User ${email} exists but could not be found`);
  await admin.auth.admin.updateUserById(existing.id, { password, user_metadata: { name, phone } });
  return existing.id;
}

import { supabaseConfig } from "./config";

let cache: { at: number; external: Record<string, boolean> } | null = null;

/**
 * Whether an OAuth provider (e.g. "google") is switched on in the Supabase
 * dashboard. signInWithOAuth() doesn't check this — it happily returns a URL
 * that then fails on Supabase's side — so we ask the public settings endpoint.
 * Cached for a minute.
 */
export async function isOAuthProviderEnabled(provider: string) {
  if (!cache || Date.now() - cache.at > 60_000) {
    const { url, key } = supabaseConfig();
    try {
      const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: "no-store" });
      const body = (await res.json()) as { external?: Record<string, boolean> };
      cache = { at: Date.now(), external: body.external ?? {} };
    } catch {
      // If the check itself fails, let Supabase decide.
      return true;
    }
  }
  return cache.external[provider] === true;
}

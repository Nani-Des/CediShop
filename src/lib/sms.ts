import { SendError } from "./send-error";

/**
 * SMS through Arkesel (https://developers.arkesel.com), server only.
 * Without ARKESEL_API_KEY, messages are skipped (and logged as such).
 */

const LIVE_API = "https://sms.arkesel.com";

function apiBase() {
  const override = process.env.ARKESEL_API_BASE;
  // A local stand-in is allowed for testing; production always talks to Arkesel.
  if (override && process.env.NODE_ENV !== "production") return override.replace(/\/$/, "");
  return LIVE_API;
}

export function smsConfigured() {
  return Boolean(process.env.ARKESEL_API_KEY);
}

/** Registered sender ID shown on the customer's phone (max 11 characters). */
export function smsSender() {
  return (process.env.ARKESEL_SENDER_ID || "CediShop").slice(0, 11);
}

/** Sends one SMS. `to` is 233XXXXXXXXX. Returns Arkesel's message id; throws on failure. */
export async function sendSms(to: string, message: string): Promise<string | null> {
  const key = process.env.ARKESEL_API_KEY;
  if (!key) throw new Error("SMS isn't configured (ARKESEL_API_KEY)");
  const res = await fetch(`${apiBase()}/api/v2/sms/send`, {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ sender: smsSender(), message, recipients: [to] }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: string; message?: string; data?: { id?: string }[] } | null;
  if (!res.ok || json?.status !== "success") throw new SendError(json?.message ?? `Arkesel error (${res.status})`, res.status);
  return json.data?.[0]?.id ?? null;
}

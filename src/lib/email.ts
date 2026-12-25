import { SendError } from "./send-error";

/**
 * Email through Resend (https://resend.com/docs/api-reference), server only.
 * Without RESEND_API_KEY, emails are skipped (and logged as such).
 */

const LIVE_API = "https://api.resend.com";

function apiBase() {
  const override = process.env.RESEND_API_BASE;
  if (override && process.env.NODE_ENV !== "production") return override.replace(/\/$/, "");
  return LIVE_API;
}

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY);
}

/** Returns Resend's email id; throws on failure. */
export async function sendEmail(input: { to: string; subject: string; html: string; text: string; replyTo?: string | null }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("Email isn't configured (RESEND_API_KEY)");
  const res = await fetch(`${apiBase()}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Until a domain is verified in Resend, onboarding@resend.dev can only email the account owner.
      from: process.env.EMAIL_FROM || "CediShop <onboarding@resend.dev>",
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!res.ok || !json?.id) throw new SendError(json?.message ?? `Resend error (${res.status})`, res.status);
  return json.id;
}

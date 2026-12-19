import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { takeNextPath } from "@/lib/auth/next-path";
import { appUrl, safeNextPath } from "@/lib/platform";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Landing point for links in Supabase emails (confirm signup, reset password).
 * Exchanges the one-time code for a session cookie, then sends the merchant on.
 *
 * Add `http://app.localhost:3000/auth/callback` (and the production equivalent)
 * to Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  // OAuth (Google) failure or cancel: Supabase sends ?error=…&error_description=…
  if (params.get("error")) return NextResponse.redirect(appUrl("/login?error=oauth"));

  const supabase = await createSupabaseServerClient();
  let ok = false;
  if (code) {
    // PKCE flow (default for @supabase/ssr).
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    // Token-hash flow (if you customise the email templates).
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  if (!ok) return NextResponse.redirect(appUrl("/login?error=link"));
  // Came from a staff invite: go back to it. A password reset must finish first.
  const remembered = next === "/reset-password" ? null : await takeNextPath();
  return NextResponse.redirect(appUrl(remembered ?? next));
}

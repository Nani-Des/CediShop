import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "./config";

/**
 * Runs in the proxy for dashboard requests: verifies the Supabase session
 * (refreshing it if the access token is about to expire) and copies any
 * updated auth cookies onto the response.
 *
 * `makeResponse` builds the response the proxy wants to return (a rewrite);
 * it's called again if Supabase updates cookies, so the rewritten request
 * sees the fresh tokens too.
 */
export async function withSupabaseSession(request: NextRequest, makeResponse: () => NextResponse) {
  const { url, key } = supabaseConfig();
  let response = makeResponse();
  const pendingHeaders: Record<string, string> = {};

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = makeResponse();
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        Object.assign(pendingHeaders, headers);
      },
    },
  });

  // getClaims() validates the JWT (and refreshes the session when needed).
  // Don't run other code between createServerClient and this call.
  const { data } = await supabase.auth.getClaims();

  for (const [k, v] of Object.entries(pendingHeaders)) response.headers.set(k, v);
  return { response, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/** Carry Supabase's refreshed cookies over onto a redirect response. */
export function copyCookies(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) to.cookies.set(cookie);
  return to;
}

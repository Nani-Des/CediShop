import { cookies } from "next/headers";
import { safeNextPath } from "@/lib/platform";

/**
 * Where to go after logging in or signing up, e.g. back to a staff invite. A
 * cookie rather than ?next=, so it also survives Google and confirmation emails.
 * Call from Server Actions and Route Handlers only.
 */
const COOKIE = "cs_next";

export async function rememberNextPath(path: string) {
  (await cookies()).set(COOKIE, path, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

/** Returns the remembered path once, then forgets it. */
export async function takeNextPath(): Promise<string | null> {
  const store = await cookies();
  const path = store.get(COOKIE)?.value;
  if (!path) return null;
  store.delete(COOKIE);
  return safeNextPath(path);
}

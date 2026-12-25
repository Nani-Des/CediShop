import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";
import { reportError } from "@/lib/monitoring/report";

/**
 * How many times something may be tried within a number of minutes.
 *
 * Many people in Ghana share one internet address (mobile networks, campus
 * wifi), so limits per address (`…Ip`) are loose and only stop floods. The
 * tight ones are per phone number, email, shop or account.
 */
const LIMITS = {
  orderIp: { max: 60, minutes: 10 },
  orderPhone: { max: 10, minutes: 60 },
  payOrder: { max: 15, minutes: 15 },
  discountIp: { max: 30, minutes: 10 },
  loginIp: { max: 100, minutes: 15 },
  /** One person guessing at one account. */
  loginEmailIp: { max: 10, minutes: 15 },
  /** Many addresses guessing at one account. Looser, or anyone could lock a merchant out. */
  loginEmail: { max: 40, minutes: 15 },
  signupIp: { max: 30, minutes: 60 },
  resetEmail: { max: 5, minutes: 60 },
  twoStep: { max: 8, minutes: 15 },
  inviteShop: { max: 20, minutes: 24 * 60 },
  payoutShop: { max: 10, minutes: 60 },
  uploadShop: { max: 200, minutes: 60 },
} as const;

export const TOO_MANY = "Too many tries. Please wait a few minutes and try again.";

/**
 * Counts a try and says whether it's one too many. If the count can't be
 * read, the try goes through: limits must never be what takes a shop down.
 */
export async function overLimit(rule: keyof typeof LIMITS, who: string): Promise<boolean> {
  // Lets local test suites run. Ignored on the live site.
  if (process.env.RATE_LIMITS === "off" && process.env.NODE_ENV !== "production") return false;
  const { max, minutes } = LIMITS[rule];
  // Hashed, so the table holds no phone numbers or addresses.
  const key = `${rule}:${createHash("sha256").update(who.toLowerCase()).digest("base64url")}`;
  const resetsAt = new Date(Date.now() + minutes * 60_000);
  const expired = sql`${rateLimits.resetsAt} <= now()`;
  try {
    const [row] = await db
      .insert(rateLimits)
      .values({ key, count: 1, resetsAt })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
          resetsAt: sql`case when ${expired} then excluded.resets_at else ${rateLimits.resetsAt} end`,
        },
      })
      .returning({ count: rateLimits.count });
    return row.count > max;
  } catch (err) {
    await reportError("rate-limit", err);
    return false;
  }
}

/** True if any of them is over. Counts them all. */
export async function anyOverLimit(...checks: [rule: keyof typeof LIMITS, who: string][]) {
  return (await Promise.all(checks.map(([rule, who]) => overLimit(rule, who)))).some(Boolean);
}

/** The visitor's internet address. Vercel sets these headers itself; visitors can't fake them there. */
export async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

/** Daily clean-up. */
export async function deleteOldRateLimits() {
  await db.delete(rateLimits).where(lt(rateLimits.resetsAt, new Date()));
}

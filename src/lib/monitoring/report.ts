import * as Sentry from "@sentry/nextjs";
import { SENTRY_DSN } from "./options";

/**
 * For errors we catch and carry on from (a failed alert, one shop in a cron
 * job): they never reach Next.js's own error hook. Server only. Never throws.
 */
export async function reportError(where: string, err: unknown) {
  console.error(`[${where}]`, err);
  if (!SENTRY_DSN) return;
  Sentry.captureException(err, { tags: { where } });
  // Serverless functions may be paused as soon as they're done: send it now.
  await Sentry.flush(2000).catch(() => {});
}

import { retryMessages } from "@/db/notify";
import { cronJob } from "@/lib/cron";

export const maxDuration = 300;

/** Every 10 minutes: tries texts and emails again that failed for a passing reason. */
export const GET = cronJob("retry-alerts", () => retryMessages());

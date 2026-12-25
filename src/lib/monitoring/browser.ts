import { SENTRY_DSN, sentryOptions } from "./options";

/** Enough to learn about a problem; a page stuck in a loop shouldn't send hundreds. */
const MAX_REPORTS = 5;
/** Sentry's parts that tidy up a report. The others watch the visitor's clicks and requests. */
const KEEP = new Set(["InboundFilters", "EventFilters", "FunctionToString", "LinkedErrors", "Dedupe", "HttpContext"]);

let reports = 0;
let sentry: Promise<typeof import("@sentry/nextjs")> | undefined;

/**
 * Reports an error in the visitor's browser. Sentry is only downloaded when
 * there is something to report, so it costs shoppers no mobile data.
 */
export function reportBrowserError(error: unknown) {
  if (!SENTRY_DSN || reports >= MAX_REPORTS) return;
  // Errors with a digest happened on the server, which already reported them.
  if (error && typeof error === "object" && "digest" in error) return;
  reports++;
  sentry ??= import("@sentry/nextjs").then((s) => {
    s.init({ ...sentryOptions, integrations: (defaults) => defaults.filter((i) => KEEP.has(i.name)) });
    return s;
  });
  sentry.then((s) => s.captureException(error)).catch(() => {});
}

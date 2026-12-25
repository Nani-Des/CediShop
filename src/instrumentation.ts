import * as Sentry from "@sentry/nextjs";
import { SENTRY_DSN, sentryOptions } from "@/lib/monitoring/options";

export function register() {
  if (SENTRY_DSN) Sentry.init(sentryOptions);
}

/** Every uncaught error in a page, Server Action, route or the proxy. Does nothing without a DSN. */
export const onRequestError = Sentry.captureRequestError;

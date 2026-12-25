import { scrubEvent } from "./scrub";

/** Not a secret: it only lets you send reports. Empty = no Sentry. */
export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

/** Errors only: no performance traces, session recordings or breadcrumbs. */
export const sentryOptions = {
  dsn: SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  maxBreadcrumbs: 0,
  // Don't collect personal details in the first place; scrubEvent is the second net.
  dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
  beforeSend: scrubEvent,
};

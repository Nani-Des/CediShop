import type { ErrorEvent } from "@sentry/nextjs";

/**
 * Takes customers' and merchants' details out of an error report before it
 * leaves for Sentry. Pure, so it's unit-tested and runs on server and browser.
 */
export function scrubText(text: string) {
  return (
    text
      // Database errors repeat the values of the failed query: names, phones, addresses.
      .replace(/\bparams: [\s\S]*$/, "params: [hidden]")
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
      .replace(/(?<!\d)(\+?233|0)[ -]?\d{2}[ -]?\d{3}[ -]?\d{4}(?!\d)/g, "[phone]")
      // Whoever has these addresses can open the receipt or accept the invite.
      .replace(/(\/order\/|\/invite\/)[\w-]+/g, "$1[id]")
      // Query strings carry payment references, searches and login codes.
      .replace(/((?:https?:\/\/|\/)[^\s?"']*)\?[^\s"')]*/g, "$1")
  );
}

function scrubAll<T>(value: T): T {
  if (typeof value === "string") return scrubText(value) as T;
  if (Array.isArray(value)) return value.map(scrubAll) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubAll(v)])) as T;
  return value;
}

/** Sentry's `beforeSend`. Keeps what went wrong and where; drops who it happened to. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const clean: ErrorEvent = { ...event };
  delete clean.user;
  delete clean.breadcrumbs;
  delete clean.extra;
  delete clean.server_name;
  // No headers, cookies, form data or IP address.
  clean.request = event.request?.url ? { url: scrubText(event.request.url), method: event.request.method } : undefined;
  clean.message = scrubAll(event.message);
  clean.logentry = event.logentry?.message ? { message: scrubText(event.logentry.message) } : undefined;
  clean.transaction = scrubAll(event.transaction);
  clean.tags = scrubAll(event.tags);
  clean.contexts = scrubAll(event.contexts);
  clean.exception = scrubAll(event.exception);
  for (const e of clean.exception?.values ?? []) {
    for (const frame of e.stacktrace?.frames ?? []) delete frame.vars;
  }
  return clean;
}

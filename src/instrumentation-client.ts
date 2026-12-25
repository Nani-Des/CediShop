import { reportBrowserError } from "@/lib/monitoring/browser";

// Errors React catches are reported by the error pages (components/error-screen.tsx).
window.addEventListener("error", (e) => {
  // No error object: a blocked image or script, or a browser extension.
  if (e.error) reportBrowserError(e.error);
});
window.addEventListener("unhandledrejection", (e) => reportBrowserError(e.reason));

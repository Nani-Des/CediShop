"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@/lib/monitoring/browser";

/** What visitors see when a page breaks. Used by every error.tsx; inherits the shop's or dashboard's look. */
export function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportBrowserError(error), [error]);
  return (
    <div role="alert" className="grid flex-1 place-items-center px-4 py-24 text-center">
      <div>
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 opacity-70">This page didn&apos;t load properly. Please try again.</p>
        <button type="button" onClick={() => retry()} className="mt-6 rounded-lg border border-current px-5 py-2.5 font-medium">
          Try again
        </button>
      </div>
    </div>
  );
}

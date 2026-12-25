"use client";

import { ErrorScreen } from "@/components/error-screen";
import "./globals.css";

/** Only when the root layout itself breaks, so it brings its own <html>. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col">
        <title>Something went wrong</title>
        <ErrorScreen {...props} />
      </body>
    </html>
  );
}

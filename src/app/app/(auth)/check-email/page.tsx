import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Check your email · CediShop" };

export default function CheckEmailPage({ searchParams }: PageProps<"/app/check-email">) {
  return (
    <div className="text-center">
      <p className="text-4xl">📬</p>
      <h1 className="mt-3 text-xl font-semibold">Check your email</h1>
      <Suspense fallback={<p className="mt-2 text-sm text-slate-500">We sent you a confirmation link.</p>}>
        <SentTo searchParams={searchParams} />
      </Suspense>
      <p className="mt-4 text-sm text-slate-500">
        Click the link in the email to confirm your account and set up your shop. It may take a minute — check your spam folder too.
      </p>
      <Link href="/login" className="mt-6 inline-block text-sm font-medium text-emerald-700 hover:underline">
        Back to log in
      </Link>
    </div>
  );
}

async function SentTo({ searchParams }: Pick<PageProps<"/app/check-email">, "searchParams">) {
  const { email } = await searchParams;
  return (
    <p className="mt-2 text-sm text-slate-600">
      We sent a confirmation link to <strong>{typeof email === "string" ? email : "your inbox"}</strong>.
    </p>
  );
}

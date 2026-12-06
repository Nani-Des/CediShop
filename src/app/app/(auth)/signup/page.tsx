import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleSignInButton, OrDivider, SignupForm } from "@/components/dashboard/auth-forms";

export const metadata: Metadata = { title: "Create your account · CediShop" };

export default function SignupPage() {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600">Step 1 of 2</p>
      <h1 className="mt-1 text-xl font-semibold">Create your account</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Free to start. No card needed.</p>
      {/* Without this boundary, Next.js 16's dev-mode instant-navigation check
          reported "an error prevented the target segment from rendering". */}
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-50" />}>
        <GoogleSignInButton label="Sign up with Google" />
        <OrDivider />
        <SignupForm />
      </Suspense>
    </>
  );
}

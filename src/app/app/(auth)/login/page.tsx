import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleSignInButton, OrDivider, LoginForm } from "@/components/dashboard/auth-forms";

export const metadata: Metadata = { title: "Log in · CediShop" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Welcome back</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Log in to manage your shop.</p>
      {/* LoginForm reads ?error= from the URL */}
      <Suspense fallback={<div className="h-80 animate-pulse rounded-lg bg-slate-50" />}>
        <GoogleSignInButton label="Continue with Google" />
        <OrDivider />
        <LoginForm />
      </Suspense>
    </>
  );
}

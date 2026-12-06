import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/dashboard/auth-forms";
import { requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Choose a new password · CediShop" };

// Reached from the reset-password email, after /auth/callback has signed the merchant in.
export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <Suspense fallback={<div className="mt-6 h-48 animate-pulse rounded-lg bg-slate-50" />}>
        <ResetFor />
      </Suspense>
    </>
  );
}

async function ResetFor() {
  const user = await requireUser();
  return (
    <>
      <p className="mb-6 mt-1 text-sm text-slate-500">For {user.email}</p>
      <ResetPasswordForm />
    </>
  );
}

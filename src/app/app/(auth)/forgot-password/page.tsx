import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/dashboard/auth-forms";

export const metadata: Metadata = { title: "Reset your password · CediShop" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Forgot your password?</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Enter your email and we&apos;ll send you a link to set a new one.</p>
      <ForgotPasswordForm />
    </>
  );
}

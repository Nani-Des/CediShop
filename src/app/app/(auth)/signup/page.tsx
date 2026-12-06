import type { Metadata } from "next";
import { SignupForm } from "@/components/dashboard/auth-forms";

export const metadata: Metadata = { title: "Create your account · CediShop" };

export default function SignupPage() {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600">Step 1 of 2</p>
      <h1 className="mt-1 text-xl font-semibold">Create your account</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Free to start. No card needed.</p>
      <SignupForm />
    </>
  );
}

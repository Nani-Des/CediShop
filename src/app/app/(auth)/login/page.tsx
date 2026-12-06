import type { Metadata } from "next";
import { LoginForm } from "@/components/dashboard/auth-forms";

export const metadata: Metadata = { title: "Log in · CediShop" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Welcome back</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Log in to manage your shop.</p>
      <LoginForm />
    </>
  );
}

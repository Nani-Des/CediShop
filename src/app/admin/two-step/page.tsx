import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { adminLogout } from "@/app/admin/actions";
import { TwoStepCode, TwoStepSetup } from "@/components/admin/two-step";
import { requireAdminPassword } from "@/lib/auth/dal";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Two-step login" };

/** Between the password and the admin area: a code from the admin's phone. */
export default function TwoStepPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">Two-step login</h1>
        <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-slate-50" />}>
          <TwoStep />
        </Suspense>
        <form action={adminLogout}>
          <button className="text-sm text-slate-500 hover:text-slate-900">Use another account</button>
        </form>
      </div>
    </div>
  );
}

async function TwoStep() {
  const admin = await requireAdminPassword();
  if (admin.twoStep) redirect("/");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.mfa.listFactors();
  return data?.totp.length ? <TwoStepCode /> : <TwoStepSetup />;
}

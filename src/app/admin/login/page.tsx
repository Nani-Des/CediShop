import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminLoginForm } from "@/components/admin/forms";

export const metadata: Metadata = { title: "Log in" };

export default function AdminLoginPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">CediShop Admin</h1>
        {/* Reads ?error= from the URL */}
        <Suspense fallback={<div className="h-56 animate-pulse rounded-lg bg-slate-50" />}>
          <AdminLoginForm />
        </Suspense>
      </div>
    </div>
  );
}

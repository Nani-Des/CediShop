import Link from "next/link";
import { Suspense } from "react";
import { adminLogout } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth/dal";

export default function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4">
          <span className="font-bold tracking-tight">
            Cedi<span className="text-emerald-600">Shop</span> Admin
          </span>
          <nav className="flex gap-4 text-sm">
            <Link href="/" className="text-slate-700 hover:text-emerald-700">
              Overview
            </Link>
            <Link href="/shops" className="text-slate-700 hover:text-emerald-700">
              Shops
            </Link>
          </nav>
          <Suspense fallback={null}>
            <Account />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl p-6 md:py-10">{children}</main>
    </>
  );
}

async function Account() {
  const admin = await requireAdmin();
  return (
    <form action={adminLogout} className="ml-auto flex items-center gap-3 text-sm text-slate-500">
      <span className="hidden sm:inline">{admin.email}</span>
      <button className="hover:text-slate-900">Log out</button>
    </form>
  );
}

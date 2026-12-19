import Link from "next/link";
import { Suspense } from "react";
import { logout, switchShop } from "@/app/app/actions";
import { NavLinks, NavLinksFallback } from "@/components/dashboard/nav";
import { ShopNotices } from "@/components/dashboard/shop-notices";
import { requireShop } from "@/lib/auth/dal";
import { shopBaseUrl } from "@/lib/platform";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex h-full flex-col gap-6 p-4">
          <Link href="/" className="px-3 text-lg font-bold tracking-tight">
            Cedi<span className="text-emerald-600">Shop</span>
          </Link>
          <Suspense fallback={<div className="h-14 animate-pulse rounded-lg bg-slate-100" />}>
            <ShopSwitcher />
          </Suspense>
          <Suspense fallback={<NavLinksFallback />}>
            <Nav />
          </Suspense>
          <div className="mt-auto">
            <Suspense fallback={null}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <Suspense fallback={null}>
          <ShopNotices />
        </Suspense>
        <Suspense fallback={<div className="m-8 h-64 animate-pulse rounded-2xl bg-slate-100" />}>{children}</Suspense>
      </main>
    </div>
  );
}

async function Nav() {
  const { shop } = await requireShop();
  return <NavLinks isOwner={shop.role === "owner"} />;
}

async function ShopSwitcher() {
  const { shop, shops } = await requireShop();
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-xs text-slate-500">Managing</p>
      {shops.length > 1 ? (
        <form action={switchShop} className="mt-1 flex gap-2">
          <select
            name="tenantId"
            defaultValue={shop.id}
            aria-label="Switch shop"
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-semibold"
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button className="rounded-md bg-slate-900 px-2 text-xs font-medium text-white">Go</button>
        </form>
      ) : (
        <p className="truncate font-semibold">{shop.name}</p>
      )}
      <a
        href={shopBaseUrl(shop)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-block text-xs font-medium text-emerald-700 hover:underline"
      >
        View my shop ↗
      </a>
      <Link href="/new-shop" className="ml-3 inline-block text-xs text-slate-500 hover:underline">
        + New shop
      </Link>
    </div>
  );
}

async function UserMenu() {
  const { user } = await requireShop();
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm">
      <span className="truncate text-slate-600" title={user.email}>
        {user.name ?? user.email}
      </span>
      <form action={logout}>
        <button className="text-slate-500 hover:text-slate-900">Log out</button>
      </form>
    </div>
  );
}

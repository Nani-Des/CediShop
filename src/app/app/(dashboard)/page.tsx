import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { CopyButton } from "@/components/dashboard/nav";
import { db } from "@/db";
import { products } from "@/db/schema";
import { countOrders } from "@/db/queries/orders";
import { requireShop } from "@/lib/auth/dal";
import { shopBaseUrl } from "@/lib/platform";

export default function DashboardHomePage({ searchParams }: PageProps<"/app">) {
  // Own Suspense boundary so client navigations between dashboard pages stay instant.
  return (
    <Suspense fallback={<div className="m-6 h-64 animate-pulse rounded-2xl bg-slate-100 md:m-10" />}>
      <DashboardHome searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardHome({ searchParams }: Pick<PageProps<"/app">, "searchParams">) {
  const { shop, user } = await requireShop();
  const { welcome, password } = await searchParams;
  const url = shopBaseUrl(shop);
  const [[{ value: productCount }], orderCounts] = await Promise.all([
    db.select({ value: count() }).from(products).where(eq(products.tenantId, shop.id)),
    countOrders(shop.id),
  ]);
  const newOrders = orderCounts.pending ?? 0;
  const f = shop.fulfillment;
  const deliveryConfigured = !!(f?.delivery.enabled || f?.pickup.instructions);

  const steps = [
    { done: true, label: "Create your shop" },
    { done: productCount > 0, label: "Add your first product", href: "/products/new" },
    { done: deliveryConfigured, label: "Set up delivery & pickup", href: "/settings" },
    { done: Boolean(shop.paystackSubaccountCode), label: "Connect Mobile Money or bank for online payments", href: "/settings#payments" },
    { done: false, label: "Share your shop link with customers" },
  ];
  const shareText = `Check out ${shop.name} — order online here: ${url}`;

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6 md:p-10">
      {welcome && (
        <div className="rounded-2xl bg-emerald-600 p-6 text-white">
          <p className="text-lg font-semibold">🎉 {shop.name} is live!</p>
          <p className="mt-1 text-emerald-50">Your shop has its own website. Next, add products so customers can start ordering.</p>
        </div>
      )}

      {newOrders > 0 && (
        <Link
          href="/orders?status=pending"
          className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 p-5 hover:bg-amber-100"
        >
          <span>
            <span className="block text-lg font-semibold text-amber-900">
              🛎️ {newOrders} new order{newOrders === 1 ? "" : "s"} or booking{newOrders === 1 ? "" : "s"}
            </span>
            <span className="text-sm text-amber-800">Contact the customer to confirm.</span>
          </span>
          <span className="font-medium text-amber-900">View →</span>
        </Link>
      )}

      {password === "updated" && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Your password has been changed.
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold">Hi {user.name?.split(" ")[0] ?? "there"} 👋</h1>
        <p className="text-slate-500">Here&apos;s what&apos;s happening with {shop.name}.</p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Your shop link</h2>
        <p className="mt-1 text-sm text-slate-500">Put it in your WhatsApp status, Instagram bio and Snapchat.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a href={url} target="_blank" rel="noopener noreferrer" className="font-mono text-emerald-700 hover:underline">
            {url.replace(/^https?:\/\//, "")}
          </a>
          <CopyButton text={url} />
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center rounded-lg bg-[#25D366] px-4 text-sm font-medium text-white hover:opacity-90"
          >
            Share on WhatsApp
          </a>
        </div>
      </section>

      {/* Setting up the shop is the owner's job; helpers can't open these pages. */}
      {shop.role === "owner" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">Getting started</h2>
          <ul className="mt-4 space-y-3">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-3">
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${
                    s.done ? "bg-emerald-600 text-white" : "border-2 border-slate-300"
                  }`}
                >
                  {s.done && "✓"}
                </span>
                {!s.done && "href" in s && s.href ? (
                  <Link href={s.href} className="font-medium text-emerald-700 hover:underline">
                    {s.label} →
                  </Link>
                ) : (
                  <span className={s.done ? "text-slate-400 line-through" : ""}>{s.label}</span>
                )}
              </li>
            ))}
          </ul>
          <Link href="/settings" className="mt-6 inline-block text-sm font-medium text-emerald-700 hover:underline">
            Edit shop details & look →
          </Link>
        </section>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { InviteForm, RemoveButton } from "@/components/dashboard/staff-forms";
import { listStaff } from "@/db/staff";
import { requireShop } from "@/lib/auth/dal";
import { formatDate, STAFF_LIMITS } from "@/lib/plans";

export const metadata: Metadata = { title: "Staff" };

export default function StaffPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 md:p-10">
      <div>
        <h1 className="text-2xl font-bold">Staff</h1>
        <p className="text-slate-500">
          Helpers log in with their own account. They can manage orders, bookings and products, but can&apos;t change settings, payouts or your plan.
        </p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
        <StaffList />
      </Suspense>
    </div>
  );
}

async function StaffList() {
  const { shop } = await requireShop();
  if (shop.role !== "owner") return <p className="text-slate-500">Only the shop owner can manage staff.</p>;
  const { staff, invites } = await listStaff(shop.id);
  const limit = STAFF_LIMITS[shop.plan];
  const used = staff.length + invites.length;

  return (
    <>
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <div>
          <h2 className="font-semibold">Invite a helper</h2>
          <p className="text-sm text-slate-500">
            {used} of {limit} place{limit === 1 ? "" : "s"} used.
            {shop.plan === "free" && (
              <>
                {" "}
                <Link href="/plan" className="font-medium text-emerald-700 hover:underline">
                  Pro includes {STAFF_LIMITS.pro}
                </Link>
              </>
            )}
          </p>
        </div>
        {/* key: forget the last link when switching shops */}
        <InviteForm key={shop.id} />
      </section>

      {used > 0 && (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white text-sm">
          {staff.map((s) => (
            <li key={s.userId} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.name ?? s.email}</span>
                <span className="block truncate text-slate-500">
                  {s.email}, since {formatDate(s.joinedAt)}
                </span>
              </span>
              <RemoveButton kind="member" id={s.userId} who={s.name ?? s.email} />
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.email}</span>
                <span className="block text-slate-500">Invited. The link works until {formatDate(i.expiresAt)}</span>
              </span>
              <RemoveButton kind="invite" id={i.id} who={i.email} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signInForInvite } from "@/app/app/staff-actions";
import { AcceptInvite } from "@/components/dashboard/staff-forms";
import { getInvite } from "@/db/staff";
import { getCurrentUser } from "@/lib/auth/dal";

export const metadata: Metadata = {
  title: "Join a shop",
  // The address is a secret: don't pass it to other sites.
  referrer: "no-referrer",
};

export default function InvitePage({ params }: PageProps<"/app/invite/[token]">) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <p className="mb-8 text-2xl font-bold tracking-tight">
        Cedi<span className="text-emerald-600">Shop</span>
      </p>
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-slate-50" />}>
          <Invite params={params} />
        </Suspense>
      </div>
    </div>
  );
}

async function Invite({ params }: Pick<PageProps<"/app/invite/[token]">, "params">) {
  const user = await getCurrentUser();
  const { token } = await params;
  const invite = await getInvite(token);

  if (!invite) {
    return (
      <>
        <h1 className="text-xl font-semibold">This invite doesn&apos;t work any more</h1>
        <p className="text-sm text-slate-600">It may have been used, cancelled or expired. Ask the shop owner for a new link.</p>
        {user && (
          <Link href="/" className="text-sm font-medium text-emerald-700 hover:underline">
            Go to your dashboard
          </Link>
        )}
      </>
    );
  }

  const rightAccount = user?.email.toLowerCase() === invite.email;
  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Help run {invite.shopName}</h1>
        <p className="mt-1 text-sm text-slate-600">
          You&apos;ll be able to manage its orders, bookings and products. This invite is for <strong>{invite.email}</strong>.
        </p>
      </div>
      {rightAccount ? (
        <AcceptInvite token={token} shopName={invite.shopName} />
      ) : (
        <>
          <p className="text-sm text-slate-600">
            {user ? `You're logged in as ${user.email}. Switch to ${invite.email} to accept.` : `Log in or create an account with ${invite.email} to accept.`}
          </p>
          <form action={signInForInvite} className="flex flex-wrap gap-3">
            <input type="hidden" name="token" value={token} />
            <button name="to" value="login" className="h-11 flex-1 rounded-lg bg-emerald-600 px-5 font-medium text-white hover:bg-emerald-700">
              Log in
            </button>
            <button name="to" value="signup" className="h-11 flex-1 rounded-lg border border-slate-300 bg-white px-5 font-medium hover:bg-slate-50">
              Create account
            </button>
          </form>
        </>
      )}
    </>
  );
}

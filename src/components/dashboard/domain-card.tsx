import { getShopDomain } from "@/db/domains";
import type { Plan } from "@/lib/payments";
import { storeUrl } from "@/lib/platform";
import { domainsConfigured } from "@/lib/vercel";
import { DomainSettings } from "./domain-settings";

/** Settings → Your own domain. Pro shops only. */
export async function DomainCard({ shop }: { shop: { id: string; slug: string; plan: Plan } }) {
  const row = await getShopDomain(shop.id);
  const address = storeUrl(shop.slug, "").replace(/^https?:\/\//, "");
  return (
    <section id="custom-domain" className="scroll-mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Your own domain</h2>
        <p className="text-sm text-slate-500">
          Use an address like yourshop.com instead of {address}. Your old links keep working and forward to the new address.
        </p>
      </div>
      {!row && shop.plan !== "pro" ? (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">
          This is part of the <strong>Pro plan</strong>. Your shop is on the Free plan; upgrades are coming soon.
        </p>
      ) : !row && !domainsConfigured() ? (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">Custom domains aren&apos;t switched on for CediShop yet.</p>
      ) : (
        <DomainSettings
          key={`${shop.id}-${row?.domain ?? ""}`}
          current={row && { domain: row.domain, live: row.liveAt !== null, failing: row.failingSince !== null, problem: row.problem, records: row.records }}
          address={address}
        />
      )}
    </section>
  );
}

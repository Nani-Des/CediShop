import { commissionPercent, DEFAULT_PAYMENT_OPTIONS, PAYSTACK_FEE_ESTIMATE_BPS, type PaymentOptions, type PayoutAccount, type Plan } from "@/lib/payments";
import { listPayoutProviders, paystackConfigured, type PayoutProvider } from "@/lib/paystack";
import Link from "next/link";
import { PaymentsSettings } from "./payments-form";

/** Settings → Payments: payout account (Paystack subaccount) + what checkout offers. */
export async function PaymentsCard({
  shop,
}: {
  shop: { id: string; plan: Plan; payout: PayoutAccount | null; paystackSubaccountCode: string | null; payments: PaymentOptions | null };
}) {
  const configured = paystackConfigured();
  let providers: Record<"mobile_money" | "bank", PayoutProvider[]> | null = null;
  if (configured) {
    providers = await Promise.all([listPayoutProviders("mobile_money"), listPayoutProviders("bank")])
      .then(([mobile_money, bank]) => ({ mobile_money, bank }))
      .catch(() => null);
  }

  return (
    <section id="payments" className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Payments</h2>
        <p className="text-sm text-slate-500">
          Let customers pay online with Mobile Money or card. Money goes straight to your account through Paystack.
        </p>
      </div>

      <PaymentsSettings
        key={shop.id}
        payout={shop.payout}
        providers={providers}
        notice={
          !configured
            ? "Online payments aren't switched on for CediShop yet. Customers can still pay you on pickup or delivery."
            : "We couldn't load the list of banks from Paystack. Please refresh in a moment."
        }
        options={shop.payments ?? DEFAULT_PAYMENT_OPTIONS}
        onlineAvailable={configured}
      />
      <p className="text-xs text-slate-500">
        CediShop&apos;s fee is {commissionPercent(shop.plan)}% of item sales (<Link href="/plan" className="underline">{shop.plan === "pro" ? "Pro" : "Free"} plan</Link>) — never of delivery fees.
        Paystack&apos;s own fee (about {PAYSTACK_FEE_ESTIMATE_BPS / 100}%) also comes from your share. Paystack pays out to your account,
        usually the next working day.
      </p>
    </section>
  );
}

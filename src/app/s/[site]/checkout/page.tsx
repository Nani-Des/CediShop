import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckoutForm } from "@/components/store/cart-ui";
import { sectionHeading } from "@/components/store/product";
import { getShop } from "@/db/queries/storefront";
import { availableMethods } from "@/lib/fulfillment";
import { availablePayments } from "@/lib/payments";
import { paystackConfigured } from "@/lib/paystack";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default function CheckoutPage({ params }: PageProps<"/s/[site]/checkout">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className={sectionHeading}>Checkout</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-store bg-store-surface" />}>
        <Checkout params={params} />
      </Suspense>
    </div>
  );
}

async function Checkout({ params }: Pick<PageProps<"/s/[site]/checkout">, "params">) {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) notFound();
  return (
    <CheckoutForm
      methods={availableMethods(shop.fulfillment)}
      fulfillment={shop.fulfillment}
      payments={availablePayments(shop.payments, shop.hasPayout && paystackConfigured())}
    />
  );
}

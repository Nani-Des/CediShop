import type { Metadata } from "next";
import { Suspense } from "react";
import { CartView } from "@/components/store/cart-ui";
import { sectionHeading } from "@/components/store/product";
import { RequestTime } from "@/components/store/request-time";
import { getShop } from "@/db/queries/storefront";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

/** The cart lives in the shopper's browser, so this page is rendered there. */
export default function CartPage({ params }: PageProps<"/s/[site]/cart">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className={sectionHeading}>Your cart</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-store bg-store-surface" />}>
        <Cart params={params} />
      </Suspense>
      <RequestTime />
    </div>
  );
}

async function Cart({ params }: Pick<PageProps<"/s/[site]/cart">, "params">) {
  const shop = await getShop((await params).site);
  return <CartView whatsapp={shop?.whatsapp && shop.whatsappOrders ? { number: shop.whatsapp, shopName: shop.name } : null} />;
}

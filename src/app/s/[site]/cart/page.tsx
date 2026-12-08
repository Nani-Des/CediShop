import type { Metadata } from "next";
import { CartView } from "@/components/store/cart-ui";
import { sectionHeading } from "@/components/store/product";
import { RequestTime } from "@/components/store/request-time";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

/** The cart lives in the shopper's browser, so this page is rendered there. */
export default function CartPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className={sectionHeading}>Your cart</h1>
      <CartView />
      <RequestTime />
    </div>
  );
}

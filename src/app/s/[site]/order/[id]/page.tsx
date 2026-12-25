import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { ClearCart, PayNow } from "@/components/store/cart-ui";
import { storeButton } from "@/components/store/product";
import { getOrder } from "@/db/orders";
import { listRefunds } from "@/db/refunds";
import { notifyNewOrder, notifyPaidOnline } from "@/db/notify";
import { confirmPayment } from "@/db/payments";
import { getShop } from "@/db/queries/storefront";
import { durationLabel, formatWhen, whereText } from "@/lib/booking";
import { formatDateTime, formatMoney } from "@/lib/money";
import { methodLabel, payLaterWhen, progressSteps } from "@/lib/order-status";
import { canPayOnlineInstead, orderIdFromReference, PAYMENT_WINDOW_MINUTES, paymentExpired } from "@/lib/payments";
import { PaystackError } from "@/lib/paystack";

// The link is the shopper's receipt: anyone with it can see the order, so never index it.
export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

export default function OrderPage({ params, searchParams }: PageProps<"/s/[site]/order/[id]">) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-store bg-store-surface" />}>
        <OrderDetails params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrderDetails({ params, searchParams }: Pick<PageProps<"/s/[site]/order/[id]">, "params" | "searchParams">) {
  // Orders are live data, read fresh on every request (never prerendered).
  await connection();
  const { site, id } = await params;
  const { placed, reference, payment } = await searchParams;
  const shop = await getShop(site);
  if (!shop || !z.uuid().safeParse(id).success) notFound();
  // Scoped by shop: an order id from another shop is "not found" here.
  let order = await getOrder(shop.id, id);
  if (!order) notFound();

  // Back from Paystack (?reference=…): ask Paystack how it went. The webhook
  // does the same in the background; whichever comes first marks it paid.
  let paymentNote: "pending" | "failed" | "unreachable" | null = payment === "error" ? "unreachable" : null;
  const backFromPaystack = typeof reference === "string" && orderIdFromReference(reference) === order.id;
  if (backFromPaystack && (order.paymentStatus === "awaiting" || (order.paymentStatus === "on_fulfillment" && order.paymentRef === reference))) {
    try {
      const result = await confirmPayment(reference);
      if (result.status === "paid") {
        order = (await getOrder(shop.id, id)) ?? order;
        if (result.newlyPaid) after(() => notifyNewOrder(result.orderId));
        if (result.switched) after(() => notifyPaidOnline(result.orderId));
      } else if (result.status === "pending" || result.status === "failed") paymentNote = result.status;
    } catch (err) {
      if (!(err instanceof PaystackError)) throw err;
      paymentNote = "unreachable";
    }
  }

  const delivery = order.deliveryMethod === "delivery";
  const { booking } = order;
  const noun = booking ? "booking" : "order";
  const firstName = order.customerName.split(" ")[0];
  const paid = order.paymentStatus === "paid";
  const awaiting = order.paymentStatus === "awaiting";
  const expired = awaiting && (order.status === "cancelled" || paymentExpired(order.createdAt));
  // Cancelled by the shop (refunded if it was paid online).
  const cancelled = !awaiting && (order.status === "cancelled" || order.status === "refunded");
  const refunded = order.status === "refunded";
  const ended = expired || cancelled;
  const n = `${booking ? "Booking" : "Order"} #${order.number}`;
  const heading = expired
    ? `${n} expired`
    : cancelled
      ? `${n} cancelled`
      : awaiting
        ? `${n}: payment needed`
        : order.status === "completed"
          ? `${n} completed`
          : booking
            ? `${n} ${order.status === "processing" ? "confirmed" : "requested"}`
          : paid
            ? `${n} paid`
            : `${n} received`;
  const lastNote = cancelled ? order.cancelReason : null;
  const summary = [
    `Hi ${shop.name}! I just ${booking ? "made booking" : "placed order"} #${order.number}:`,
    ...order.items.map((i) => `• ${i.quantity} × ${i.name}`),
    `Total: ${formatMoney(order.totalMinor)} (${booking ? formatWhen(booking.startsAt) : delivery ? "delivery" : "pickup"})${paid ? " — paid online" : ""}`,
  ].join("\n");

  return (
    <div className="space-y-8">
      {placed && <ClearCart />}
      <div className="text-center">
        <p className="text-5xl" aria-hidden>
          {expired ? "⌛" : cancelled ? "😔" : awaiting ? "💳" : "🎉"}
        </p>
        <h1 className="mt-4 text-3xl font-bold bold:font-black bold:uppercase minimal:font-light">
          {heading}
        </h1>
        <p className="mt-2 text-store-muted">
          {expired
            ? `This ${noun} was cancelled because payment wasn't completed in time. You haven't been charged.`
            : cancelled
              ? `${shop.name} cancelled this ${noun}${lastNote ? `: “${lastNote}”` : "."}${refunded ? ` Your ${formatMoney(order.totalMinor)} refund is on its way and can take a few working days to reach you.` : ""}`
              : awaiting
              ? `Your ${noun} is saved, but it isn't paid yet. We'll hold your ${booking ? "time" : "items"} for ${PAYMENT_WINDOW_MINUTES} minutes.`
              : booking
                ? order.status === "pending"
                  ? `Thanks, ${firstName}! We're holding this time for you. ${shop.name} will confirm on ${order.customerPhone}.`
                  : order.status === "completed"
                    ? `Thanks for choosing ${shop.name}, ${firstName}!`
                    : `You're all set, ${firstName}. See you then!`
              : `Thanks, ${firstName}! ${shop.name} will contact you on ${order.customerPhone}${paid ? " about your order." : " to confirm."}`}
        </p>
      </div>

      {booking && (
        <section className={`rounded-store border-2 border-store-primary p-5 text-center ${ended ? "opacity-60" : ""}`}>
          <p className="text-xl font-semibold">{formatWhen(booking.startsAt)}</p>
          <p className="mt-1 text-sm text-store-muted">
            {durationLabel((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000)} ·{" "}
            {whereText(booking.location, shop.location, order.deliveryAddress)}
          </p>
        </section>
      )}

      {!awaiting && !cancelled && (
        <ol className="grid auto-cols-fr grid-flow-col gap-2 text-center text-xs" aria-label={`${methodLabel(order.deliveryMethod)} progress`}>
          {progressSteps(order.status, order.deliveryMethod).map((step) => (
            <li key={step.status} aria-current={step.current ? "step" : undefined} className="space-y-2">
              <span className={`block h-1.5 rounded-full ${step.done ? "bg-store-primary" : "bg-store-muted/20"}`} />
              <span className={step.current ? "font-semibold" : step.done ? "" : "text-store-muted"}>{step.label}</span>
            </li>
          ))}
        </ol>
      )}

      {awaiting && !expired && (
        <div className="space-y-3 rounded-store border border-store-primary/30 bg-store-primary/10 p-5 text-sm">
          {paymentNote === "pending" && (
            <p role="status">
              ⏳ We&apos;re waiting for your payment to go through. If you approved it on your phone, <Link href={`/order/${order.id}?reference=${encodeURIComponent(reference as string)}`} className="font-medium underline">check again</Link> in a minute.
            </p>
          )}
          {paymentNote === "failed" && <p role="alert">That payment didn&apos;t go through. You haven&apos;t been charged — please try again.</p>}
          {paymentNote === "unreachable" && <p role="alert">We couldn&apos;t reach the payment service. Please try again.</p>}
          <PayNow orderId={order.id} label={`Pay ${formatMoney(order.totalMinor)} now`} />
        </div>
      )}

      {canPayOnlineInstead(order, shop) && (
        <div className="space-y-3 rounded-store border border-store-muted/20 p-5 text-sm">
          {paymentNote === "pending" && (
            <p role="status">
              ⏳ We&apos;re waiting for your payment to go through. If you approved it on your phone, <Link href={`/order/${order.id}?reference=${encodeURIComponent(reference as string)}`} className="font-medium underline">check again</Link> in a minute.
            </p>
          )}
          {paymentNote === "failed" && <p role="alert">That payment didn&apos;t go through. You haven&apos;t been charged. You can try again, or pay {booking ? "on the day" : delivery ? "on delivery" : "on pickup"} as planned.</p>}
          {paymentNote === "unreachable" && <p role="alert">We couldn&apos;t reach the payment service. Please try again.</p>}
          <p className="text-store-muted">Rather pay now? Pay with Mobile Money or card, and there&apos;s nothing to pay {booking ? "on the day" : delivery ? "on delivery" : "at pickup"}.</p>
          <PayNow orderId={order.id} label={`Pay ${formatMoney(order.totalMinor)} online instead`} variant="secondary" />
        </div>
      )}

      <section className={`space-y-4 rounded-store bg-store-surface p-6 bold:border-2 bold:border-store-fg ${ended ? "opacity-60" : ""}`}>
        <ul className="space-y-2">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span>
                {i.quantity} × {i.name}
              </span>
              <span className="tabular-nums">{formatMoney(i.unitPriceMinor * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-store-muted/20 pt-3 text-sm">
          <Row label="Subtotal" value={formatMoney(order.subtotalMinor)} />
          {order.discountMinor > 0 && <Row label={`Discount (${order.discountCode})`} value={`−${formatMoney(order.discountMinor)}`} />}
          {!booking && <Row label={delivery ? "Delivery" : "Pickup"} value={order.deliveryFeeMinor ? formatMoney(order.deliveryFeeMinor) : "Free"} />}
        </div>
        <div className="flex justify-between border-t border-store-muted/20 pt-3 text-lg font-semibold">
          <span>{paid ? "Paid" : "Total"}</span>
          <span className="tabular-nums">{formatMoney(order.totalMinor)}</span>
        </div>
        <Refunds tenantId={shop.id} orderId={order.id} />
      </section>

      {!ended && (
        <section className="space-y-2 text-sm">
          {!booking && (
            <p>
              <strong>{delivery ? "Delivery to:" : "Pickup:"}</strong>{" "}
              {delivery ? order.deliveryAddress : (shop.fulfillment.pickup.instructions ?? shop.location ?? "The shop will tell you where.")}
            </p>
          )}
          <p>
            <strong>Payment:</strong>{" "}
            {paid
              ? `paid online${order.paidAt ? ` on ${formatDateTime(order.paidAt)}` : ""} ✓`
              : order.totalMinor === 0
                ? "nothing to pay."
              : awaiting
                ? "not paid yet."
                : `pay ${shop.name} ${booking ? payLaterWhen("booking") : delivery ? "when you receive your order" : "when you pick it up"} — cash or Mobile Money.`}
          </p>
          {order.notes && (
            <p>
              <strong>Your note:</strong> {order.notes}
            </p>
          )}
        </section>
      )}

      <div className="flex flex-col items-center gap-3">
        {shop.whatsapp && !awaiting && (
          <a href={`https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(summary)}`} target="_blank" rel="noopener noreferrer" className={storeButton}>
            Send {noun} to {shop.name} on WhatsApp
          </a>
        )}
        <Link href="/" className="text-sm text-store-muted underline">
          Back to the shop
        </Link>
        {!ended && <p className="text-xs text-store-muted">Keep this page&apos;s link — it&apos;s your receipt.</p>}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-store-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** Money the shop sent back, with its note. Refunds that failed aren't shown: the shop sorts those out. */
async function Refunds({ tenantId, orderId }: { tenantId: string; orderId: string }) {
  const refunds = (await listRefunds(tenantId, orderId)).filter((r) => r.status !== "failed");
  if (!refunds.length) return null;
  return (
    <ul className="space-y-1 border-t border-store-muted/20 pt-3 text-sm">
      {refunds.map((r) => (
        <li key={r.id} className="flex justify-between gap-3">
          <span>
            Refunded{r.kind === "duplicate" ? ` (${(r.note ?? "").toLowerCase()})` : r.note ? `: ${r.note}` : ""}
            <span className="block text-store-muted">{r.status === "processed" ? "Sent back to you" : "On its way: it can take a few working days"}</span>
          </span>
          <span className="shrink-0 tabular-nums">−{formatMoney(r.amountMinor)}</span>
        </li>
      ))}
    </ul>
  );
}

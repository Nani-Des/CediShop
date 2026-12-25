"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { checkout, payOrder, refreshCart, type CheckoutState } from "@/app/s/store-actions";
import { MAX_LINE_QUANTITY } from "@/lib/cart-limits";
import { deliveryFeeFor, type DeliveryMethod, type Fulfillment } from "@/lib/fulfillment";
import { imageUrl } from "@/lib/images";
import { payLaterWhen } from "@/lib/order-status";
import type { PaymentChoice } from "@/lib/payments";
import { formatMoney } from "@/lib/money";
import { cart, useCart, type CartLine } from "./cart-store";
import { DiscountField, useDiscount } from "./discount-ui";
import { storeButton, storeButtonSecondary } from "./product";

// ─── Product page ───────────────────────────────────────────────────────────

export function AddToCart({ product }: { product: Omit<CartLine, "quantity"> }) {
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const max = Math.min(product.maxQuantity ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <QuantityStepper value={qty} max={max} onChange={setQty} label={product.name} />
        <button
          type="button"
          onClick={() => {
            cart.add(product, qty);
            setAdded(true);
          }}
          className={`${storeButton} flex-1 sm:flex-none`}
        >
          Add to cart
        </button>
      </div>
      {added && (
        <p role="status" className="text-sm">
          Added to your cart.{" "}
          <Link href="/cart" className="font-medium text-store-primary underline">
            View cart & checkout →
          </Link>
        </p>
      )}
    </div>
  );
}

function QuantityStepper({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) {
  const btn = "grid h-10 w-10 place-items-center text-lg disabled:opacity-30";
  return (
    <div className="inline-flex items-center rounded-full border border-store-muted/30 bold:rounded-none minimal:rounded-store">
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label={`One less ${label}`}>
        −
      </button>
      <span className="w-8 text-center tabular-nums" aria-live="polite" aria-label={`Quantity of ${label}`}>
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`One more ${label}`}>
        +
      </button>
    </div>
  );
}

// ─── Header ─────────────────────────────────────────────────────────────────

export function CartButton() {
  const { count } = useCart();
  return (
    <Link href="/cart" className="relative grid h-9 w-9 place-items-center hover:text-store-primary" aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
        <path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="9.5" cy="19" r="1.3" />
        <circle cx="17" cy="19" r="1.3" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-store-primary px-1 text-[11px] font-bold text-store-primary-fg">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

// ─── Cart page ──────────────────────────────────────────────────────────────

/** Re-checks the cart against the server once, so prices/stock are current. */
function useSyncedCart() {
  const state = useCart();
  const [notice, setNotice] = useState<string | null>(null);
  // Only re-check when the set of products changes, not on quantity edits.
  const productKey = state.lines
    .map((l) => l.productId)
    .sort()
    .join(",");

  useEffect(() => {
    if (!productKey) return;
    let cancelled = false;
    refreshCart(productKey.split(",")).then((fresh) => {
      if (cancelled) return;
      if (cart.sync(fresh)) setNotice("Your cart was updated with the latest prices and stock.");
    });
    return () => {
      cancelled = true;
    };
  }, [productKey]);

  return { ...state, notice, setNotice };
}

/** "Hi Kofi Bakes! I'd like to order: …", for shops that take orders by chat. */
function whatsappOrderUrl(number: string, shopName: string, lines: CartLine[], subtotalMinor: number) {
  const text = [
    `Hi ${shopName}! I'd like to order:`,
    ...lines.map((l) => `• ${l.quantity} × ${l.name} (${formatMoney(l.priceMinor * l.quantity)})`),
    `Total: ${formatMoney(subtotalMinor)}, before delivery`,
  ].join("\n");
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export function CartView({ whatsapp }: { whatsapp: { number: string; shopName: string } | null }) {
  const { lines, subtotalMinor, notice } = useSyncedCart();

  if (lines.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-5xl" aria-hidden>
          🛒
        </p>
        <p className="mt-4 text-lg">Your cart is empty.</p>
        <Link href="/#products" className={`${storeButton} mt-6`}>
          Start shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_340px]">
      <div>
        {notice && <Notice>{notice}</Notice>}
        <ul className="divide-y divide-store-muted/15">
          {lines.map((l) => (
            <li key={l.productId} className="flex gap-4 py-5">
              <Link href={`/p/${l.slug}`} className="shrink-0">
                <Thumb line={l} />
              </Link>
              <div className="min-w-0 flex-1">
                <Link href={`/p/${l.slug}`} className="font-medium hover:text-store-primary">
                  {l.name}
                </Link>
                <p className="text-sm text-store-muted">{formatMoney(l.priceMinor)} each</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <QuantityStepper
                    value={l.quantity}
                    max={Math.min(l.maxQuantity ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY)}
                    onChange={(n) => cart.setQuantity(l.productId, n)}
                    label={l.name}
                  />
                  <button type="button" onClick={() => cart.remove(l.productId)} className="text-sm text-store-muted underline hover:text-store-fg">
                    Remove
                  </button>
                </div>
              </div>
              <p className="font-medium tabular-nums">{formatMoney(l.priceMinor * l.quantity)}</p>
            </li>
          ))}
        </ul>
      </div>
      <aside className="h-fit space-y-4 rounded-store bg-store-surface p-6 bold:border-2 bold:border-store-fg">
        <div className="flex justify-between text-lg font-semibold">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatMoney(subtotalMinor)}</span>
        </div>
        <p className="text-sm text-store-muted">Delivery or pickup is chosen at checkout.</p>
        <Link href="/checkout" className={`${storeButton} w-full`}>
          Checkout
        </Link>
        {whatsapp && (
          <a
            href={whatsappOrderUrl(whatsapp.number, whatsapp.shopName, lines, subtotalMinor)}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-center font-medium text-store-primary underline"
          >
            Order on WhatsApp
          </a>
        )}
        <Link href="/#products" className="block text-center text-sm text-store-muted underline">
          Continue shopping
        </Link>
      </aside>
    </div>
  );
}

function Thumb({ line }: { line: CartLine }) {
  return line.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imageUrl(line.image, 160)} alt="" className="h-20 w-20 rounded-store bg-store-surface object-cover" />
  ) : (
    <span className="grid h-20 w-20 place-items-center rounded-store bg-store-surface text-2xl font-bold text-store-primary/60">
      {line.name.slice(0, 1)}
    </span>
  );
}

export function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "error" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`mb-4 rounded-store border px-4 py-3 text-sm ${
        tone === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-store-primary/30 bg-store-primary/10"
      }`}
    >
      {children}
    </div>
  );
}

// ─── Checkout ───────────────────────────────────────────────────────────────

export function CheckoutForm({ methods, fulfillment, payments }: { methods: DeliveryMethod[]; fulfillment: Fulfillment; payments: PaymentChoice[] }) {
  const { lines, subtotalMinor, notice, setNotice } = useSyncedCart();
  const [state, formAction, pending] = useActionState(async (prev: CheckoutState, data: FormData) => {
    const result = await checkout(prev, data);
    if (result.cartChanged) {
      // The server says the cart is stale: pull fresh data so the shopper sees what changed.
      const fresh = await refreshCart(lines.map((l) => l.productId));
      cart.sync(fresh);
      setNotice(null);
    }
    return result;
  }, {} as CheckoutState);
  const [, startTransition] = useTransition();
  const [method, setMethod] = useState<DeliveryMethod>(methods[0]);
  const [payment, setPayment] = useState<PaymentChoice>(payments[0]);
  const payOnline = payment === "online";
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const zones = fulfillment.delivery.zones ?? [];
  const [zone, setZone] = useState("");
  // Null until the customer picks one of the shop's areas.
  const deliveryFee = method === "delivery" ? deliveryFeeFor(fulfillment, zone) : 0;
  const discount = useDiscount(subtotalMinor);
  const total = subtotalMinor - discount.discountMinor + (deliveryFee ?? 0);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  if (lines.length === 0) {
    return (
      <div className="py-16 text-center">
        {/* e.g. the last item sold out while they were checking out: say why the cart emptied. */}
        {state.error && (
          <div className="mx-auto mb-6 max-w-md text-left">
            <Notice tone="error">{state.error}</Notice>
          </div>
        )}
        <p className="text-lg">Your cart is empty.</p>
        <Link href="/#products" className={`${storeButton} mt-6`}>
          Start shopping
        </Link>
      </div>
    );
  }

  const input = fieldClass;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10 lg:grid-cols-[1fr_360px]">
      <input type="hidden" name="items" value={JSON.stringify(lines.map((l) => ({ productId: l.productId, quantity: l.quantity })))} />
      <input type="hidden" name="expectedSubtotal" value={subtotalMinor} />
      {deliveryFee !== null && <input type="hidden" name="expectedTotal" value={total} />}
      <Honeypot />

      <div className="space-y-8">
        {notice && <Notice>{notice}</Notice>}
        {state.error && <Notice tone="error">{state.error}</Notice>}

        <CustomerFields e={e} v={v} />

        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-semibold">How do you want to get it?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((m) => (
              <label
                key={m}
                className={`cursor-pointer rounded-store border-2 p-4 transition ${method === m ? "border-store-primary" : "border-store-muted/20 hover:border-store-muted/40"}`}
              >
                <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="sr-only" />
                <span className="flex items-center justify-between font-medium">
                  {m === "pickup" ? "Pick up" : "Delivery"}
                  <span className="text-sm font-normal text-store-muted">
                    {m === "pickup" ? "Free" : deliveryPrice(fulfillment)}
                  </span>
                </span>
                <span className="mt-1 block text-sm text-store-muted">
                  {m === "pickup" ? (fulfillment.pickup.instructions ?? "We'll tell you where and when.") : (fulfillment.delivery.note ?? "We'll bring it to you.")}
                </span>
              </label>
            ))}
          </div>
          {method === "delivery" && zones.length > 0 && (
            <CheckoutField label="Delivery area" name="zone" error={e.zone?.[0]}>
              <select id="zone" name="zone" value={zone} onChange={(ev) => setZone(ev.target.value)} className={input} aria-invalid={!!e.zone || undefined}>
                <option value="">Choose your area</option>
                {zones.map((z) => (
                  <option key={z.name} value={z.name}>
                    {z.name} ({z.feeMinor ? formatMoney(z.feeMinor) : "free"})
                  </option>
                ))}
              </select>
            </CheckoutField>
          )}
          {method === "delivery" && (
            <CheckoutField label="Delivery address" name="address" error={e.address?.[0]} hint="Hall and room number, or a landmark the rider can find.">
              <textarea id="address" name="address" rows={2} defaultValue={v.address} className={input} aria-invalid={!!e.address || undefined} />
            </CheckoutField>
          )}
          <CheckoutField label="Notes for the shop (optional)" name="notes" error={e.notes?.[0]}>
            <textarea id="notes" name="notes" rows={2} defaultValue={v.notes} placeholder="e.g. Less pepper, please" className={input} />
          </CheckoutField>
        </fieldset>

        <PaymentPicker payments={payments} payment={payment} onChange={setPayment} laterLabel={`Pay ${payLaterWhen(method)}`} />
      </div>

      <aside className="h-fit space-y-4 rounded-store bg-store-surface p-6 bold:border-2 bold:border-store-fg">
        <h2 className="text-lg font-semibold">Order summary</h2>
        <ul className="space-y-2 text-sm">
          {lines.map((l) => (
            <li key={l.productId} className="flex justify-between gap-3">
              <span>
                {l.quantity} × {l.name}
              </span>
              <span className="tabular-nums">{formatMoney(l.priceMinor * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-store-muted/20 pt-3 text-sm">
          <Row label="Subtotal" value={formatMoney(subtotalMinor)} />
          {discount.discountMinor > 0 && <Row label="Discount" value={`−${formatMoney(discount.discountMinor)}`} />}
          <Row
            label={method === "delivery" ? "Delivery" : "Pickup"}
            value={deliveryFee === null ? "Choose your area" : deliveryFee ? formatMoney(deliveryFee) : "Free"}
          />
        </div>
        <DiscountField subtotalMinor={subtotalMinor} discount={discount} error={e.code?.[0]} errorCode={v.code} />
        <div className="flex justify-between border-t border-store-muted/20 pt-3 text-lg font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(total)}</span>
        </div>
        <p className="text-sm text-store-muted">
          {payOnline
            ? "🔒 You'll pay with Mobile Money or card on Paystack's secure page, then come back here."
            : `💵 Pay the shop when you ${method === "delivery" ? "receive your order" : "pick it up"} — cash or Mobile Money.`}
        </p>
        <button type="submit" disabled={pending} className={`${storeButton} w-full disabled:opacity-60`}>
          {pending ? (payOnline ? "Taking you to payment…" : "Placing order…") : payOnline && total > 0 ? `Pay ${formatMoney(total)}` : "Place order"}
        </button>
      </aside>
    </form>
  );
}

/** What the Delivery card says before an area is chosen. */
function deliveryPrice(f: Fulfillment) {
  const fees = f.delivery.zones?.length ? f.delivery.zones.map((z) => z.feeMinor) : [f.delivery.feeMinor];
  const lowest = Math.min(...fees);
  const price = lowest ? formatMoney(lowest) : "Free";
  return fees.some((fee) => fee !== lowest) ? `From ${lowest ? price : formatMoney(0)}` : price;
}

export const fieldClass =
  "block w-full rounded-store border border-store-muted/30 bg-store-bg px-3 py-2.5 text-store-fg outline-none focus:border-store-primary aria-invalid:border-red-500";

/** For spam bots — invisible to people and screen readers. */
export function Honeypot() {
  return <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />;
}

/** Name, phone and email — shared by checkout and booking. */
export function CustomerFields({ e, v }: { e: NonNullable<CheckoutState["fieldErrors"]>; v: Record<string, string> }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-2 text-lg font-semibold">Your details</legend>
      <CheckoutField label="Full name" name="name" error={e.name?.[0]}>
        <input id="name" name="name" autoComplete="name" defaultValue={v.name} className={fieldClass} aria-invalid={!!e.name || undefined} required />
      </CheckoutField>
      <CheckoutField label="Phone number" name="phone" error={e.phone?.[0]} hint="The shop will call or WhatsApp you on this number.">
        <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="024 123 4567" defaultValue={v.phone} className={fieldClass} aria-invalid={!!e.phone || undefined} required />
      </CheckoutField>
      <CheckoutField label="Email (optional)" name="email" error={e.email?.[0]}>
        <input id="email" name="email" type="email" autoComplete="email" defaultValue={v.email} className={fieldClass} aria-invalid={!!e.email || undefined} />
      </CheckoutField>
    </fieldset>
  );
}

/** "Pay now" or pay in person; just a hidden input when the shop offers only one. */
export function PaymentPicker({
  payments,
  payment,
  onChange,
  laterLabel,
}: {
  payments: PaymentChoice[];
  payment: PaymentChoice;
  onChange: (p: PaymentChoice) => void;
  laterLabel: string;
}) {
  if (payments.length < 2) return <input type="hidden" name="payment" value={payment} />;
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-lg font-semibold">How do you want to pay?</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {payments.map((p) => (
          <label
            key={p}
            className={`cursor-pointer rounded-store border-2 p-4 transition ${payment === p ? "border-store-primary" : "border-store-muted/20 hover:border-store-muted/40"}`}
          >
            <input type="radio" name="payment" value={p} checked={payment === p} onChange={() => onChange(p)} className="sr-only" />
            <span className="block font-medium">{p === "online" ? "Pay now" : laterLabel}</span>
            <span className="mt-1 block text-sm text-store-muted">
              {p === "online" ? "Mobile Money or card, securely through Paystack." : "Cash or Mobile Money to the shop."}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CheckoutField({ label, name, error, hint, children }: { label: string; name: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? <p className="text-sm text-red-600">{error}</p> : hint ? <p className="text-xs text-store-muted">{hint}</p> : null}
    </div>
  );
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-store-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** On the order confirmation page: the order is placed, so empty the cart. */
export function ClearCart() {
  useEffect(() => cart.clear(), []);
  return null;
}

/** Receipt page: retry Paystack for an online order that isn't paid yet. */
export function PayNow({ orderId, label, variant = "primary" }: { orderId: string; label: string; variant?: "primary" | "secondary" }) {
  const [state, formAction, pending] = useActionState(payOrder, {});
  return (
    <form action={formAction} className="w-full space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <button type="submit" disabled={pending} className={`${variant === "primary" ? storeButton : storeButtonSecondary} w-full disabled:opacity-60`}>
        {pending ? "Taking you to payment…" : label}
      </button>
    </form>
  );
}

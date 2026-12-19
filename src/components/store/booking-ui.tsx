"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { book } from "@/app/s/store-actions";
import { durationLabel, formatDay, type DayAvailability, type ServiceLocation } from "@/lib/booking";
import { formatMoney } from "@/lib/money";
import type { PaymentChoice } from "@/lib/payments";
import type { FormState } from "@/lib/validation";
import { CheckoutField, CustomerFields, fieldClass, Honeypot, Notice, PaymentPicker, Row } from "./cart-ui";
import { DiscountField, useDiscount } from "./discount-ui";
import { storeButton } from "./product";

const chip = "cursor-pointer rounded-store border-2 text-center transition has-focus-visible:ring-2 has-focus-visible:ring-store-primary";
const chipTone = (on: boolean) => (on ? "border-store-primary bg-store-primary text-store-primary-fg" : "border-store-muted/20 hover:border-store-primary");

/** Pick a day and time, leave your details, choose how to pay. */
export function BookingForm({
  service,
  days,
  payments,
  where,
}: {
  service: { id: string; name: string; priceMinor: number; durationMinutes: number; location: ServiceLocation };
  days: DayAvailability[];
  payments: PaymentChoice[];
  where: string;
}) {
  const [state, formAction, pending] = useActionState(book, {} as FormState);
  const [, startTransition] = useTransition();
  const [pickedDate, setDate] = useState(days[0]?.date);
  const [pickedTime, setTime] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentChoice>(payments[0]);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const payOnline = payment === "online";
  const discount = useDiscount(service.priceMinor);
  const total = service.priceMinor - discount.discountMinor;

  // `days` is refreshed when a time was just taken, so the picks may be gone.
  const day = days.find((d) => d.date === pickedDate) ?? days[0];
  const time = pickedTime && day?.times.includes(pickedTime) ? pickedTime : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  if (!day) {
    return (
      <div className="space-y-4">
        {(state.error ?? e.slot) && <Notice tone="error">{state.error ?? e.slot?.[0]}</Notice>}
        <p className="rounded-store bg-store-surface p-8 text-center">No free times at the moment. Please check back soon or contact the shop.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10 lg:grid-cols-[1fr_360px]">
      <input type="hidden" name="productId" value={service.id} />
      <input type="hidden" name="expectedPrice" value={service.priceMinor} />
      <input type="hidden" name="expectedTotal" value={total} />
      <input type="hidden" name="slot" value={time ? `${day.date}T${time}` : ""} />
      <Honeypot />

      <div className="min-w-0 space-y-8">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {e.slot && <Notice tone="error">{e.slot[0]}</Notice>}

        <fieldset className="min-w-0">
          <legend className="mb-3 text-lg font-semibold">Pick a day</legend>
          <div className="flex gap-2 overflow-x-auto p-1 pb-3">
            {days.map((d) => {
              const [weekday, number, month] = formatDay(d.date).split(" ");
              return (
                <label key={d.date} className={`${chip} ${chipTone(d.date === day.date)} relative w-16 shrink-0 py-2`}>
                  <input
                    type="radio"
                    name="day"
                    value={d.date}
                    checked={d.date === day.date}
                    onChange={() => setDate(d.date)}
                    className="sr-only"
                    aria-label={formatDay(d.date)}
                  />
                  <span className="block text-xs">{weekday}</span>
                  <span className="block text-lg font-semibold">{number}</span>
                  <span className="block text-xs">{month}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-lg font-semibold">Pick a time on {formatDay(day.date)}</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {day.times.map((t) => (
              <label key={t} className={`${chip} ${chipTone(t === time)} relative py-2 tabular-nums`}>
                <input type="radio" name="time" value={t} checked={t === time} onChange={() => setTime(t)} className="sr-only" />
                {t}
              </label>
            ))}
          </div>
        </fieldset>

        <CustomerFields e={e} v={v} />
        {service.location === "customer" && (
          <CheckoutField label="Where should we come?" name="address" error={e.address?.[0]} hint="Hall and room number, or a landmark.">
            <textarea id="address" name="address" rows={2} defaultValue={v.address} className={fieldClass} aria-invalid={!!e.address || undefined} />
          </CheckoutField>
        )}
        <CheckoutField label="Notes for the shop (optional)" name="notes" error={e.notes?.[0]}>
          <textarea id="notes" name="notes" rows={2} defaultValue={v.notes} className={fieldClass} />
        </CheckoutField>
        <PaymentPicker payments={payments} payment={payment} onChange={setPayment} laterLabel="Pay at the appointment" />
      </div>

      <aside className="h-fit space-y-4 rounded-store bg-store-surface p-6 bold:border-2 bold:border-store-fg">
        <h2 className="text-lg font-semibold">{service.name}</h2>
        <div className="space-y-1 text-sm">
          <Row label="When" value={time ? `${formatDay(day.date)}, ${time}` : "Pick a time"} />
          <Row label="Takes" value={durationLabel(service.durationMinutes)} />
          <p className="pt-1">
            <span className="text-store-muted">Where:</span> {where}
          </p>
        </div>
        {discount.discountMinor > 0 && (
          <div className="space-y-1 text-sm">
            <Row label="Price" value={formatMoney(service.priceMinor)} />
            <Row label="Discount" value={`−${formatMoney(discount.discountMinor)}`} />
          </div>
        )}
        <DiscountField subtotalMinor={service.priceMinor} discount={discount} error={e.code?.[0]} errorCode={v.code} />
        <div className="flex justify-between border-t border-store-muted/20 pt-3 text-lg font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(total)}</span>
        </div>
        <p className="text-sm text-store-muted">
          {payOnline ? "🔒 You'll pay with Mobile Money or card on Paystack's secure page, then come back here. " : "💵 Pay the shop at the appointment. "}
          The shop will confirm your booking.
        </p>
        <button type="submit" disabled={pending} className={`${storeButton} w-full disabled:opacity-60`}>
          {pending ? (payOnline ? "Taking you to payment…" : "Booking…") : payOnline && total > 0 ? `Pay ${formatMoney(total)}` : "Request booking"}
        </button>
      </aside>
    </form>
  );
}

"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { updateFulfillment } from "@/app/app/actions";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui/form";
import type { Fulfillment } from "@/lib/fulfillment";
import { toCedisInput } from "@/lib/money";
import type { FormState } from "@/lib/validation";

export function FulfillmentForm({ initial }: { initial: Fulfillment }) {
  const [state, formAction, pending] = useActionState(updateFulfillment, {} as FormState);
  const [, startTransition] = useTransition();
  const [pickup, setPickup] = useState(initial.pickup.enabled);
  const [delivery, setDelivery] = useState(initial.delivery.enabled);
  const e = state.fieldErrors ?? {};

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Delivery & pickup</h2>
        <p className="text-sm text-slate-500">How customers get their orders. Shown at checkout.</p>
      </div>

      <div className="space-y-3">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="pickupEnabled" checked={pickup} onChange={(ev) => setPickup(ev.target.checked)} className="mt-1 h-4 w-4 accent-emerald-600" />
          <span>
            <span className="block text-sm font-medium">Customers can pick up</span>
            <span className="text-xs text-slate-500">Free. They collect from you.</span>
          </span>
        </label>
        {pickup && (
          <Field label="Pickup instructions" name="pickupInstructions" errors={e.pickupInstructions} hint="Where and when, e.g. “Legon Hall Annex B, room 12 — 4pm to 8pm”.">
            <Textarea name="pickupInstructions" rows={2} defaultValue={initial.pickup.instructions ?? ""} invalid={!!e.pickupInstructions} />
          </Field>
        )}
        {e.pickupEnabled && <p className="text-sm text-red-600">{e.pickupEnabled[0]}</p>}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-5">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="deliveryEnabled" checked={delivery} onChange={(ev) => setDelivery(ev.target.checked)} className="mt-1 h-4 w-4 accent-emerald-600" />
          <span>
            <span className="block text-sm font-medium">We deliver</span>
            <span className="text-xs text-slate-500">You bring orders to the customer.</span>
          </span>
        </label>
        {delivery && (
          <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
            <Field label="Delivery fee (GH₵)" name="deliveryFee" errors={e.deliveryFee} hint="Leave empty for free delivery.">
              <Input name="deliveryFee" inputMode="decimal" placeholder="5.00" defaultValue={toCedisInput(initial.delivery.feeMinor || null)} invalid={!!e.deliveryFee} />
            </Field>
            <Field label="Where you deliver" name="deliveryNote" errors={e.deliveryNote} hint="e.g. “All halls on Legon campus, same day”.">
              <Input name="deliveryNote" defaultValue={initial.delivery.note ?? ""} invalid={!!e.deliveryNote} />
            </Field>
          </div>
        )}
      </div>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} variant="secondary">
        Save delivery options
      </Button>
    </form>
  );
}

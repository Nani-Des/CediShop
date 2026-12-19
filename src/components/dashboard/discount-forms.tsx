"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { addDiscount, removeDiscount, toggleDiscount } from "@/app/app/discount-actions";
import { Alert, Button, Field, Input, Select } from "@/components/ui/form";
import type { DiscountKind } from "@/lib/discounts";
import type { FormState } from "@/lib/validation";

export function DiscountForm({ today }: { today: string }) {
  // A new key after each saved code gives an empty form for the next one.
  const [saved, setSaved] = useState<{ n: number; message?: string }>({ n: 0 });
  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="font-semibold">New code</h2>
      {saved.message && <Alert tone="success">{saved.message}</Alert>}
      <Fields key={saved.n} today={today} onSaved={(message) => setSaved((s) => ({ n: s.n + 1, message }))} />
    </section>
  );
}

function Fields({ today, onSaved }: { today: string; onSaved: (message?: string) => void }) {
  const [state, formAction, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const result = await addDiscount(prev, data);
    if (result.ok) onSaved(result.message);
    return result;
  }, {} as FormState);
  const [, startTransition] = useTransition();
  const [kind, setKind] = useState<DiscountKind>("percent");
  const e = state.fieldErrors ?? {};

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Code" name="code" errors={e.code} hint="Letters and numbers, e.g. WELCOME10.">
          <Input name="code" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="uppercase" invalid={!!e.code} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Takes off" name="kind">
            <Select name="kind" value={kind} onChange={(ev) => setKind(ev.target.value as DiscountKind)}>
              <option value="percent">Percent (%)</option>
              <option value="amount">Amount (GH₵)</option>
            </Select>
          </Field>
          {kind === "percent" ? (
            <Field key="percent" label="Percent" name="percent" errors={e.percent}>
              <Input name="percent" inputMode="numeric" placeholder="10" invalid={!!e.percent} />
            </Field>
          ) : (
            <Field key="amount" label="Amount" name="amount" errors={e.amount}>
              <Input name="amount" inputMode="decimal" placeholder="5.00" invalid={!!e.amount} />
            </Field>
          )}
        </div>
        <Field label="Minimum spend (GH₵)" name="minSpend" errors={e.minSpend} hint="Leave empty for any amount.">
          <Input name="minSpend" inputMode="decimal" invalid={!!e.minSpend} />
        </Field>
        <Field label="How many times it can be used" name="maxUses" errors={e.maxUses} hint="By all customers together. Leave empty for no limit.">
          <Input name="maxUses" inputMode="numeric" invalid={!!e.maxUses} />
        </Field>
        <Field label="Last day" name="endsOn" errors={e.endsOn} hint="Leave empty to keep it going.">
          <Input name="endsOn" type="date" min={today} invalid={!!e.endsOn} />
        </Field>
        <label className="flex items-center gap-3 text-sm sm:pt-6">
          <input type="checkbox" name="oncePerCustomer" defaultChecked className="h-4 w-4 accent-emerald-600" />
          Each phone number can use it once
        </label>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Button pending={pending}>Create code</Button>
    </form>
  );
}

export function DiscountActions({ id, code, isActive }: { id: string; code: string; isActive: boolean }) {
  return (
    <div className="flex gap-4 font-medium">
      <form action={toggleDiscount}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="active" value={String(!isActive)} />
        <button aria-label={`Turn ${code} ${isActive ? "off" : "on"}`} className="text-emerald-700 hover:underline">
          Turn {isActive ? "off" : "on"}
        </button>
      </form>
      <form
        action={removeDiscount}
        onSubmit={(e) => {
          if (!confirm(`Delete ${code}? Orders that used it keep their discount.`)) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={id} />
        <button aria-label={`Delete ${code}`} className="text-red-700 hover:underline">
          Delete
        </button>
      </form>
    </div>
  );
}

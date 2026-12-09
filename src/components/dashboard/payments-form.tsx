"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { savePayout, updatePaymentOptions, type PayoutState } from "@/app/app/payment-actions";
import { Alert, Button, Field, Input, Select } from "@/components/ui/form";
import type { PaymentOptions, PayoutAccount, PayoutType } from "@/lib/payments";
import type { PayoutProvider } from "@/lib/paystack";

/** Keeps typed values after a failed save (React resets uncontrolled forms after an action). */
function useFormAction(action: (prev: PayoutState, data: FormData) => Promise<PayoutState>) {
  const [state, formAction, pending] = useActionState(action, {} as PayoutState);
  const [, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  return { state, pending, onSubmit, e: state.fieldErrors ?? {} };
}

/**
 * Settings → Payments. Holds the current payout account on the client, so
 * connecting one immediately unlocks "Pay online" below.
 */
export function PaymentsSettings({
  payout: initialPayout,
  providers,
  notice,
  options,
  onlineAvailable,
}: {
  payout: PayoutAccount | null;
  /** null when online payments can't be set up right now (see notice). */
  providers: Record<PayoutType, PayoutProvider[]> | null;
  notice: string | null;
  options: PaymentOptions;
  onlineAvailable: boolean;
}) {
  const [payout, setPayout] = useState(initialPayout);
  const [opts, setOpts] = useState(options);
  const canPayOnline = onlineAvailable && Boolean(payout);
  return (
    <>
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Payout account</h3>
        {providers ? (
          <PayoutForm
            payout={payout}
            providers={providers}
            onSaved={(account, connected) => {
              setPayout(account);
              // The first account switches online payment on (the server did the same).
              if (connected) setOpts((o) => ({ ...o, online: true }));
            }}
          />
        ) : (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{notice}</p>
        )}
      </div>
      <div className="space-y-3 border-t border-slate-100 pt-5">
        <h3 className="text-sm font-semibold">At checkout, customers can…</h3>
        {/* key: remount when online payment becomes possible, so the checkbox is enabled and ticked */}
        <PaymentOptionsForm key={String(canPayOnline)} initial={opts} canPayOnline={canPayOnline} />
      </div>
    </>
  );
}

function PayoutForm({
  payout,
  providers,
  onSaved,
}: {
  payout: PayoutAccount | null;
  providers: Record<PayoutType, PayoutProvider[]>;
  onSaved: (account: PayoutAccount, connected: boolean) => void;
}) {
  const [editing, setEditing] = useState(!payout);
  const { state, pending, onSubmit, e } = useFormAction(async (prev, data) => {
    const result = await savePayout(prev, data);
    if (result.ok && result.payout) {
      // Back to the summary, and tell the panel (unlocks "Pay online").
      setEditing(false);
      onSaved(result.payout, Boolean(result.connected));
    }
    return result;
  });
  const [type, setType] = useState<PayoutType>(payout?.type ?? "mobile_money");
  const list = providers[type];

  if (!editing && payout) {
    return (
      <div className="space-y-3">
        {state.ok && <Alert tone="success">{state.message}</Alert>}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="text-sm">
            <p className="font-medium">
              {payout.bankName} ••••{payout.accountLast4}
            </p>
            <p className="text-slate-500">{payout.accountName ?? (payout.type === "mobile_money" ? "Mobile Money" : "Bank account")}</p>
          </div>
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
            Change
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-800">Where should we send your money?</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["mobile_money", "bank"] as const).map((t) => (
            <label
              key={t}
              className={`cursor-pointer rounded-lg border-2 px-3 py-2.5 text-center text-sm font-medium ${type === t ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}
            >
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              {t === "mobile_money" ? "📱 Mobile Money" : "🏦 Bank account"}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={type === "mobile_money" ? "Network" : "Bank"} name="bankCode" errors={e.bankCode}>
          {/* key: reset the choice when switching between MoMo and bank */}
          <Select key={type} name="bankCode" defaultValue={payout?.type === type ? payout.bankCode : ""} invalid={!!e.bankCode}>
            <option value="" disabled>
              Choose…
            </option>
            {list.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={type === "mobile_money" ? "Mobile Money number" : "Account number"} name="accountNumber" errors={e.accountNumber}>
          <Input name="accountNumber" inputMode="numeric" autoComplete="off" placeholder={type === "mobile_money" ? "024 123 4567" : ""} invalid={!!e.accountNumber} />
        </Field>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <div className="flex gap-3">
        <Button pending={pending}>{payout ? "Save payout account" : "Connect payout account"}</Button>
        {payout && (
          <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function PaymentOptionsForm({ initial, canPayOnline }: { initial: PaymentOptions; canPayOnline: boolean }) {
  const { state, pending, onSubmit, e } = useFormAction(updatePaymentOptions);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <label className={`flex items-start gap-3 ${canPayOnline ? "" : "opacity-50"}`}>
        <input type="checkbox" name="online" defaultChecked={initial.online && canPayOnline} disabled={!canPayOnline} className="mt-1 h-4 w-4 accent-emerald-600" />
        <span>
          <span className="block text-sm font-medium">Pay online — Mobile Money or card</span>
          <span className="text-xs text-slate-500">{canPayOnline ? "Paid before you prepare the order." : "Connect a payout account first."}</span>
        </span>
      </label>
      {e.online && <p className="text-sm text-red-600">{e.online[0]}</p>}
      <label className="flex items-start gap-3">
        <input type="checkbox" name="onFulfillment" defaultChecked={initial.onFulfillment} className="mt-1 h-4 w-4 accent-emerald-600" />
        <span>
          <span className="block text-sm font-medium">Pay on pickup or delivery</span>
          <span className="text-xs text-slate-500">Customer pays you cash or MoMo when they get the order.</span>
        </span>
      </label>
      {e.onFulfillment && <p className="text-sm text-red-600">{e.onFulfillment[0]}</p>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} variant="secondary">
        Save payment options
      </Button>
    </form>
  );
}

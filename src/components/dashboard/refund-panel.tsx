"use client";

import { useActionState, useState } from "react";
import { checkOrderPayment, refundMoney } from "@/app/app/order-actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import { formatMoney, toCedisInput } from "@/lib/money";
import type { FormState } from "@/lib/validation";

type Refund = { id: string; amountMinor: number; note: string | null; status: string; kind: string; failureReason: string | null };

/** Paid orders: what has been refunded, and "Refund money" for the owner. */
export function RefundPanel({
  orderId,
  refunds,
  remainingMinor,
  canRefund,
  openOrder,
}: {
  orderId: string;
  refunds: Refund[];
  remainingMinor: number;
  /** Owner, and money left to refund. */
  canRefund: boolean;
  /** Still being worked on: refunding all of it means cancelling. */
  openOrder: boolean;
}) {
  const [state, action, pending] = useActionState(refundMoney, {} as FormState);
  const [open, setOpen] = useState(false);
  const e = state.fieldErrors ?? {};
  if (!refunds.length && !canRefund && !state.ok) return null;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-sm">
      <h2 className="font-semibold">Refunds</h2>
      {refunds.length > 0 && (
        <ul className="space-y-2">
          {refunds.map((r) => (
            <li key={r.id} className={`rounded-lg px-3 py-2 ${r.status === "failed" ? "bg-red-50 text-red-900" : "bg-slate-50"}`}>
              <p className="flex justify-between gap-3 font-medium">
                <span>{r.kind === "duplicate" ? `Returned automatically: ${(r.note ?? "").toLowerCase()}` : (r.note ?? "Refund")}</span>
                <span className="shrink-0 tabular-nums">{formatMoney(r.amountMinor)}</span>
              </p>
              <p className={r.status === "failed" ? "" : "text-slate-500"}>
                {r.status === "processed"
                  ? "Refunded ✓"
                  : r.status === "failed"
                    ? `Failed: ${r.failureReason}. The money is still with you: try again, or pay the customer back yourself.`
                    : "Requested. Paystack is processing it, which can take a few working days."}
              </p>
            </li>
          ))}
        </ul>
      )}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      {canRefund && !open && (
        <button type="button" onClick={() => setOpen(true)} className="font-medium text-emerald-700 hover:underline">
          Refund money…
        </button>
      )}
      {canRefund && open && (
        <form
          action={action}
          noValidate
          onSubmit={(ev) => {
            const amount = new FormData(ev.currentTarget).get("amount");
            if (!confirm(`Refund GH₵${amount} to the customer through Paystack? This can't be undone.`)) ev.preventDefault();
          }}
          className="space-y-4"
        >
          <input type="hidden" name="orderId" value={orderId} />
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <Field
            label="Amount (GH₵)"
            name="amount"
            errors={e.amount}
            hint={
              openOrder
                ? `Up to ${formatMoney(remainingMinor - 1)}. To refund all of it, cancel the order instead: that also puts the items back.`
                : `Up to ${formatMoney(remainingMinor)}.`
            }
          >
            <Input
              name="amount"
              inputMode="decimal"
              defaultValue={state.values?.amount ?? (openOrder ? "" : toCedisInput(remainingMinor))}
              invalid={!!e.amount}
              className="max-w-40"
            />
          </Field>
          <Field label="Note to the customer" name="note" errors={e.note} hint="We text it to them, e.g. “Sorry, the chin chin was sold out”.">
            <Input name="note" maxLength={160} defaultValue={state.values?.note} invalid={!!e.note} />
          </Field>
          <div className="flex items-center gap-3">
            <Button pending={pending}>Refund</Button>
            <button type="button" onClick={() => setOpen(false)} className="text-slate-600 hover:underline">
              Never mind
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Awaiting payment: ask Paystack now, e.g. when the customer says they've paid. */
export function CheckPayment({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(checkOrderPayment, {} as FormState);
  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="orderId" value={orderId} />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} variant="secondary">
        Check payment with Paystack
      </Button>
    </form>
  );
}

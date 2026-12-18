"use client";

import { useActionState, useState } from "react";
import { updateOrderStatus } from "@/app/app/order-actions";
import { Alert, Button } from "@/components/ui/form";
import { actionLabel, type Method, type OrderStatus } from "@/lib/order-status";
import type { FormState } from "@/lib/validation";

/** The next steps for an order: one main button, plus "Cancel order" (with an optional reason). */
export function OrderActions({
  orderId,
  allowed,
  method,
  refundLabel,
}: {
  orderId: string;
  allowed: OrderStatus[];
  method: Method;
  /** e.g. "GH₵45.00" when cancelling refunds an online payment. */
  refundLabel: string | null;
}) {
  const [state, formAction, pending] = useActionState(updateOrderStatus, {} as FormState);
  const [cancelling, setCancelling] = useState(false);
  const forward = allowed.filter((s) => s !== "cancelled");
  const noun = method === "booking" ? "booking" : "order";
  const canCancel = allowed.includes("cancelled");

  if (allowed.length === 0) return state.ok ? <Alert tone="success">{state.message}</Alert> : null;

  return (
    <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
      <h2 className="text-sm font-semibold text-emerald-900">Next step</h2>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}

      {!cancelling && (
        <div className="flex flex-wrap items-center gap-3">
          {forward.map((to) => (
            <form key={to} action={formAction}>
              <input type="hidden" name="orderId" value={orderId} />
              <input type="hidden" name="to" value={to} />
              <Button pending={pending}>{actionLabel(to, method)}</Button>
            </form>
          ))}
          {canCancel && (
            <button type="button" onClick={() => setCancelling(true)} className="text-sm font-medium text-red-600 hover:underline">
              Cancel {noun}…
            </button>
          )}
        </div>
      )}

      {/* canCancel: once cancelled, the refreshed order has no further steps */}
      {cancelling && canCancel && (
        <form action={formAction} className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="to" value="cancelled" />
          <p className="text-sm text-red-900">
            {refundLabel
              ? `The customer paid online: cancelling refunds ${refundLabel} to them through Paystack. `
              : ""}
            {method === "booking" ? "The time becomes free again" : "Items go back in stock"} and we text the customer.
          </p>
          <label htmlFor="reason" className="block text-sm font-medium text-red-900">
            Reason (optional — included in the text)
          </label>
          <input
            id="reason"
            name="reason"
            maxLength={200}
            placeholder={method === "booking" ? "e.g. I'm travelling that day" : "e.g. We've run out of meat pies today"}
            className="block w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm outline-none focus:border-red-400"
          />
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {pending ? "Cancelling…" : refundLabel ? `Cancel & refund ${refundLabel}` : `Cancel ${noun}`}
            </button>
            <button type="button" onClick={() => setCancelling(false)} className="text-sm text-slate-600 hover:underline">
              Keep {noun}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

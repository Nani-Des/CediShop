"use client";

import { useActionState } from "react";
import { buyPro } from "@/app/app/plan-actions";
import { Alert, Button } from "@/components/ui/form";
import type { PlanPeriod } from "@/lib/plans";
import type { FormState } from "@/lib/validation";

export function BuyPro({ options }: { options: { period: PlanPeriod; label: string; price: string; note?: string }[] }) {
  const [state, action, pending] = useActionState(buyPro, {} as FormState);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {options.map((o) => (
          <div key={o.period} className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
            <span>
              <span className="block text-sm text-slate-600">{o.label}</span>
              <span className="block text-lg font-semibold">{o.price}</span>
              {o.note && <span className="block text-xs text-emerald-700">{o.note}</span>}
            </span>
            <Button name="period" value={o.period} disabled={pending} aria-label={`Pay ${o.price} for ${o.label}`}>
              Pay
            </Button>
          </div>
        ))}
      </div>
      {pending && <p role="status" className="text-sm text-slate-500">Opening the payment page…</p>}
      {state.error && <Alert tone="error">{state.error}</Alert>}
    </form>
  );
}

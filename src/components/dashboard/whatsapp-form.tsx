"use client";

import { useActionState, useState, useTransition } from "react";
import { updateWhatsappOrders } from "@/app/app/actions";
import { Alert, Button } from "@/components/ui/form";
import type { FormState } from "@/lib/validation";

/** Settings → WhatsApp orders: whether the cart offers "Order on WhatsApp". */
export function WhatsAppForm({ initial, hasNumber }: { initial: boolean; hasNumber: boolean }) {
  const [state, formAction, pending] = useActionState(updateWhatsappOrders, {} as FormState);
  const [, startTransition] = useTransition();
  const [enabled, setEnabled] = useState(initial);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
    >
      <div>
        <h2 className="font-semibold">WhatsApp orders</h2>
        <p className="text-sm text-slate-500">
          These arrive as chats, not under Orders: they don&apos;t hold stock, take online payment or count in your sales.
        </p>
      </div>
      <label className="flex items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="whatsappOrders" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
        Show “Order on WhatsApp” in the cart
      </label>
      {!hasNumber && <p className="text-sm text-amber-800">Add your WhatsApp number in the shop details below. Until then the button stays hidden.</p>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} variant="secondary">
        Save
      </Button>
    </form>
  );
}

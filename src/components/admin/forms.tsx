"use client";

import { useSearchParams } from "next/navigation";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { adminLogin, restoreShop, setShopPlan, suspendShop } from "@/app/admin/actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import type { FormState } from "@/lib/validation";

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLogin, {} as FormState);
  const denied = useSearchParams().get("error") === "not-admin";
  return (
    <form action={action} className="space-y-5">
      {state.error ? <Alert tone="error">{state.error}</Alert> : denied && <Alert tone="error">This account isn&apos;t an admin.</Alert>}
      <Field label="Email" name="email">
        <Input name="email" type="email" autoComplete="email" defaultValue={state.values?.email} required />
      </Field>
      <Field label="Password" name="password">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button pending={pending} className="w-full">
        Log in
      </Button>
    </form>
  );
}

export function StatusControls({ id, name, suspended }: { id: string; name: string; suspended: boolean }) {
  const [suspendState, suspend, suspending] = useActionState(suspendShop, {} as FormState);
  const [restoreState, restore, restoring] = useActionState(restoreShop, {} as FormState);
  const errors = suspendState.fieldErrors?.reason;

  if (suspended) {
    return (
      <form action={restore} className="space-y-4">
        <input type="hidden" name="id" value={id} />
        {restoreState.error && <Alert tone="error">{restoreState.error}</Alert>}
        <Button pending={restoring}>Reopen shop</Button>
      </form>
    );
  }
  return (
    <form
      action={suspend}
      noValidate
      onSubmit={(e) => {
        if (!confirm(`Suspend ${name}? Customers can't open it until you reopen it.`)) e.preventDefault();
      }}
      className="space-y-4"
    >
      <input type="hidden" name="id" value={id} />
      <Field label="Reason" name="reason" errors={errors} hint="The merchant sees this, and gets it by SMS and email.">
        <Input name="reason" defaultValue={suspendState.values?.reason} invalid={!!errors} />
      </Field>
      {suspendState.error && <Alert tone="error">{suspendState.error}</Alert>}
      <Button pending={suspending} variant="secondary" className="text-red-700">
        Suspend shop
      </Button>
    </form>
  );
}

export function PlanControls({ id, current, until }: { id: string; current: "free" | "until" | "unlimited"; until: string }) {
  const [state, formAction, pending] = useActionState(setShopPlan, {} as FormState);
  const [, startTransition] = useTransition();
  const [choice, setChoice] = useState(current);
  const errors = state.fieldErrors?.until;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  const options = { free: "Free", until: "Pro until a date", unlimited: "Pro, no end date" } as const;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <fieldset className="space-y-2">
        <legend className="sr-only">Plan</legend>
        {(Object.keys(options) as (keyof typeof options)[]).map((value) => (
          <label key={value} className="flex items-center gap-3 text-sm">
            <input type="radio" name="choice" value={value} checked={choice === value} onChange={() => setChoice(value)} className="h-4 w-4 accent-emerald-600" />
            {options[value]}
          </label>
        ))}
      </fieldset>
      {choice === "until" && (
        <Field label="Last day" name="until" errors={errors}>
          <Input name="until" type="date" defaultValue={until} invalid={!!errors} className="max-w-48" />
        </Field>
      )}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} variant="secondary">
        Save plan
      </Button>
    </form>
  );
}

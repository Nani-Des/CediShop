"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup } from "@/app/app/actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import type { FormState } from "@/lib/validation";

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, {} as FormState);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Your name" name="name" errors={e.name}>
        <Input name="name" autoComplete="name" defaultValue={v.name} invalid={!!e.name} required />
      </Field>
      <Field label="Email" name="email" errors={e.email}>
        <Input name="email" type="email" autoComplete="email" defaultValue={v.email} invalid={!!e.email} required />
      </Field>
      <Field label="Phone number" name="phone" errors={e.phone} hint="We'll send order alerts here.">
        <Input
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="024 123 4567"
          defaultValue={v.phone}
          invalid={!!e.phone}
          required
        />
      </Field>
      <Field label="Password" name="password" errors={e.password} hint="At least 8 characters.">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} invalid={!!e.password} required />
      </Field>
      <Button pending={pending} className="w-full">
        Create account
      </Button>
      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {} as FormState);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Email" name="email" errors={e.email}>
        <Input name="email" type="email" autoComplete="email" defaultValue={v.email} invalid={!!e.email} required />
      </Field>
      <Field label="Password" name="password" errors={e.password}>
        <Input name="password" type="password" autoComplete="current-password" invalid={!!e.password} required />
      </Field>
      <Button pending={pending} className="w-full">
        Log in
      </Button>
      <p className="text-center text-sm text-slate-600">
        New to CediShop?{" "}
        <Link href="/signup" className="font-medium text-emerald-700 hover:underline">
          Create your shop
        </Link>
      </p>
    </form>
  );
}

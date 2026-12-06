"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { login, requestPasswordReset, signInWithGoogle, signup, updatePassword } from "@/app/app/actions";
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
  const urlError = useSearchParams().get("error");
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {!state.error && urlError === "link" && (
        <Alert tone="error">That link is invalid or has expired. Log in, or request a new reset link.</Alert>
      )}
      {!state.error && urlError === "oauth" && (
        <Alert tone="error">Google sign-in was cancelled or didn&apos;t complete. Please try again.</Alert>
      )}
      <Field label="Email" name="email" errors={e.email}>
        <Input name="email" type="email" autoComplete="email" defaultValue={v.email} invalid={!!e.email} required />
      </Field>
      <Field
        label="Password"
        name="password"
        errors={e.password}
        hint={
          <Link href="/forgot-password" className="text-emerald-700 hover:underline">
            Forgot your password?
          </Link>
        }
      >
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

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {} as FormState);
  const e = state.fieldErrors ?? {};
  if (state.ok) return <Alert tone="success">{state.message}</Alert>;

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Email" name="email" errors={e.email}>
        <Input name="email" type="email" autoComplete="email" defaultValue={state.values?.email} invalid={!!e.email} required />
      </Field>
      <Button pending={pending} className="w-full">
        Send reset link
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Back to log in
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {} as FormState);
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="New password" name="password" errors={e.password} hint="At least 8 characters.">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} invalid={!!e.password} required />
      </Field>
      <Field label="Confirm new password" name="confirm" errors={e.confirm}>
        <Input name="confirm" type="password" autoComplete="new-password" invalid={!!e.confirm} required />
      </Field>
      <Button pending={pending} className="w-full">
        Save new password
      </Button>
    </form>
  );
}

/**
 * "Continue with Google" — its own form, so it works next to the email/password
 * form. Styled per Google's sign-in branding guidelines.
 */
export function GoogleSignInButton({ label = "Continue with Google" }: { label?: string }) {
  const [state, action, pending] = useActionState(signInWithGoogle, {} as FormState);
  return (
    <form action={action} className="space-y-3">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <button
        disabled={pending}
        className="flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
      >
        {pending ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
        ) : (
          <GoogleLogo />
        )}
        {label}
      </button>
    </form>
  );
}

export function OrDivider() {
  return (
    <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-slate-400">
      <span className="h-px flex-1 bg-slate-200" />
      or
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  );
}

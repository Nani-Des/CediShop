"use client";

import { useActionState } from "react";
import { confirmTwoStep, startTwoStep, type TwoStepSetupState } from "@/app/admin/actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import type { FormState } from "@/lib/validation";

export function TwoStepCode({ button = "Log in" }: { button?: string }) {
  const [state, action, pending] = useActionState(confirmTwoStep, {} as FormState);
  const errors = state.fieldErrors?.code;
  return (
    <form action={action} noValidate className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Code from your authenticator app" name="code" errors={errors}>
        <Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus invalid={!!errors} />
      </Field>
      <Button pending={pending} className="w-full">
        {button}
      </Button>
    </form>
  );
}

/** First login: connect an authenticator app. */
export function TwoStepSetup() {
  const [state, action, pending] = useActionState(startTwoStep, {} as TwoStepSetupState);

  if (!state.qr) {
    return (
      <form action={action} className="space-y-5 text-sm text-slate-600">
        <p>Admins log in with their password and a code from their phone. You need an authenticator app, such as Google Authenticator or Microsoft Authenticator.</p>
        {state.error && <Alert tone="error">{state.error}</Alert>}
        <Button pending={pending} className="w-full">
          Set it up
        </Button>
      </form>
    );
  }
  return (
    <div className="space-y-5 text-sm text-slate-600">
      <p>Scan this with your authenticator app, then type the 6-digit code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- an inline image, nothing to optimise */}
      <img src={state.qr} alt="QR code for your authenticator app" width={200} height={200} className="mx-auto" />
      <p>
        Can&apos;t scan it? Type this key into the app: <code className="break-all font-mono text-slate-900">{state.secret}</code>
      </p>
      <TwoStepCode button="Finish" />
    </div>
  );
}

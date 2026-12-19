"use client";

import { useActionState } from "react";
import { acceptStaffInvite, cancelStaffInvite, inviteStaff, removeStaffMember, type InviteState } from "@/app/app/staff-actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import type { FormState } from "@/lib/validation";
import { CopyButton } from "./nav";

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteStaff, {} as InviteState);
  const errors = state.fieldErrors?.email;
  return (
    <div className="space-y-4">
      <form action={action} noValidate className="max-w-md space-y-4">
        <Field label="Their email" name="email" errors={errors}>
          <Input name="email" type="email" autoComplete="off" defaultValue={state.values?.email} invalid={!!errors} />
        </Field>
        {state.error && <Alert tone="error">{state.error}</Alert>}
        <Button pending={pending}>Invite</Button>
      </form>
      {state.link && (
        <div role="status" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p>{state.message}</p>
          <p className="break-all font-mono text-xs">{state.link}</p>
          <div className="flex flex-wrap gap-3">
            <CopyButton text={state.link} />
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Join my shop on CediShop: ${state.link}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center rounded-lg bg-[#25D366] px-4 text-sm font-medium text-white hover:opacity-90"
            >
              Send on WhatsApp
            </a>
          </div>
          <p>The link isn&apos;t shown again. If it gets lost, invite the same email once more.</p>
        </div>
      )}
    </div>
  );
}

export function RemoveButton({ kind, id, who }: { kind: "member" | "invite"; id: string; who: string }) {
  const member = kind === "member";
  return (
    <form
      action={member ? removeStaffMember : cancelStaffInvite}
      onSubmit={(e) => {
        if (member && !confirm(`Remove ${who}? They lose access to your shop straight away.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name={member ? "userId" : "id"} value={id} />
      <button aria-label={member ? `Remove ${who}` : `Cancel invite for ${who}`} className="text-sm font-medium text-red-700 hover:underline">
        {member ? "Remove" : "Cancel invite"}
      </button>
    </form>
  );
}

export function AcceptInvite({ token, shopName }: { token: string; shopName: string }) {
  const [state, action, pending] = useActionState(acceptStaffInvite, {} as FormState);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Button pending={pending} className="w-full">
        Join {shopName}
      </Button>
    </form>
  );
}

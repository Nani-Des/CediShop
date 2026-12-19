"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { checkShopDomain, connectShopDomain, disconnectShopDomain } from "@/app/app/domain-actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import type { DnsRecord } from "@/lib/domains";
import type { FormState } from "@/lib/validation";

type Current = { domain: string; live: boolean; failing: boolean; problem: string | null; records: DnsRecord[] };

export function DomainSettings({ current, address }: { current: Current | null; address: string }) {
  return current ? <Connected current={current} address={address} /> : <ConnectForm />;
}

function ConnectForm() {
  const [state, formAction, pending] = useActionState(connectShopDomain, {} as FormState);
  const [, startTransition] = useTransition();
  const errors = state.fieldErrors?.domain;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
      <Field label="Domain" name="domain" errors={errors} hint="Buy one from a domain seller first, then enter it here.">
        <Input name="domain" placeholder="yourshop.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} invalid={!!errors} />
      </Field>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Button pending={pending} variant="secondary">
        Connect domain
      </Button>
    </form>
  );
}

const PURPOSE: Record<DnsRecord["purpose"], string> = {
  owner: "Proves the domain is yours",
  address: "Opens your shop",
  www: "Makes www work too",
  vercel: "Releases it from another website account",
};

function Connected({ current, address }: { current: Current; address: string }) {
  const [state, check, checking] = useActionState(checkShopDomain, {} as FormState);
  const [, disconnect, disconnecting] = useActionState(disconnectShopDomain, {} as FormState);
  const { domain, live, failing, problem, records } = current;
  // Once live, only show records that still need attention.
  const shown = live ? records.filter((r) => !r.ok) : records;

  return (
    <div className="space-y-5">
      <p className="flex flex-wrap items-center gap-3">
        <span className="break-all text-lg font-semibold">{domain}</span>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${live ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
          {live ? "Connected" : "Not connected yet"}
        </span>
      </p>

      {live && !failing && (
        <p className="text-sm text-slate-600">
          Customers now see your shop at {domain}. Visits to {address} forward there within a minute.
        </p>
      )}
      {live && failing && (
        <Alert tone="error">
          {domain} isn&apos;t pointing to CediShop at the moment. If this continues, your shop goes back to {address}.
        </Alert>
      )}
      {/* With every record in place we're only waiting for the certificate: nothing is wrong. */}
      {problem && <Alert tone={records.every((r) => r.ok) ? "success" : "error"}>{problem}</Alert>}

      {shown.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            {live
              ? "These records are missing or wrong where you bought your domain:"
              : "Log in where you bought your domain, open its DNS settings and add these records. If there's already an A or CNAME record with the same name, replace it. Leave everything else alone, so your email keeps working."}
          </p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {shown.map((r) => (
              <li key={`${r.type}-${r.name}-${r.value}`} className="space-y-2 p-4 text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{PURPOSE[r.purpose]}</span>
                  <span className={r.ok ? "text-emerald-700" : "text-slate-500"}>{r.ok ? "✓ Found" : "Not found yet"}</span>
                </p>
                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[5rem_12rem_1fr]">
                  <Cell label="Type" value={r.type} />
                  <Cell label="Name" value={r.name} copy />
                  <Cell label="Value" value={r.value} copy />
                </dl>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">New records usually show up within an hour, but can take up to two days.</p>
        </div>
      )}

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.message && (
        <p role="status" className="text-sm text-slate-600">
          {state.message}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <form action={check}>
          <Button pending={checking} variant="secondary">
            Check now
          </Button>
        </form>
        <form
          action={disconnect}
          onSubmit={(e) => {
            const effect = live ? `Your shop goes back to ${address}, and links to ${domain} stop working.` : "You can connect it again later.";
            if (!confirm(`Disconnect ${domain}? ${effect}`)) e.preventDefault();
          }}
        >
          <button disabled={disconnecting || checking} className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50">
            {disconnecting ? "Disconnecting…" : "Disconnect domain"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Cell({ label, value, copy }: { label: string; value: string; copy?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="flex items-start gap-2">
        <code className="min-w-0 break-all">{value}</code>
        {copy && (
          <button
            type="button"
            aria-label={`Copy ${label.toLowerCase()} ${value}`}
            onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => {})}
            className="shrink-0 text-xs font-medium text-emerald-700 hover:underline"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </dd>
    </div>
  );
}

"use client";

import { useActionState, useState } from "react";
import { updateLogo } from "@/app/app/catalog-actions";
import { ImageUploader } from "@/components/dashboard/image-uploader";
import { Alert, Button } from "@/components/ui/form";
import type { FormState } from "@/lib/validation";

export function LogoForm({ logoUrl }: { logoUrl: string | null }) {
  const [state, action, pending] = useActionState(updateLogo, {} as FormState);
  const [uploading, setUploading] = useState(false);

  return (
    <form action={action} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Logo</h2>
        <p className="text-sm text-slate-500">Shown at the top of your shop. A square image works best.</p>
      </div>
      <ImageUploader
        kind="branding"
        name="logoUrl"
        initial={logoUrl ? [logoUrl] : []}
        max={1}
        label="Upload logo"
        onBusyChange={setUploading}
      />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} disabled={uploading} variant="secondary">
        Save logo
      </Button>
    </form>
  );
}

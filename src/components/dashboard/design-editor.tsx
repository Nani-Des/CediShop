"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { updateDesign } from "@/app/app/catalog-actions";
import { ImageUploader } from "@/components/dashboard/image-uploader";
import { Alert, Button } from "@/components/ui/form";
import { SECTION_INFO, TEMPLATE_NAMES, TEMPLATES, type TemplateName, type ThemeSection } from "@/lib/theme";
import type { FormState } from "@/lib/validation";

type Field = "heading" | "subheading" | "ctaLabel";
const FIELD_LABELS: Record<Field, string> = { heading: "Heading", subheading: "Subheading", ctaLabel: "Button text" };

/**
 * Design page: template, homepage sections (show/hide, order, text) and the
 * banner photo, with the real storefront previewed beside it. The preview
 * reloads after each save.
 */
export function DesignEditor({
  initial,
  previewUrl,
}: {
  initial: { template: TemplateName; sections: ThemeSection[]; bannerUrl: string | null };
  previewUrl: string;
}) {
  const [previewKey, setPreviewKey] = useState(0);
  const [state, formAction, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const result = await updateDesign(prev, data);
    if (result.ok) setPreviewKey((k) => k + 1);
    return result;
  }, {} as FormState);
  const [, startTransition] = useTransition();
  const [template, setTemplate] = useState(initial.template);
  const [sections, setSections] = useState(initial.sections);
  const [open, setOpen] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);

  const update = (i: number, patch: Partial<Record<Field | "hidden", string | boolean>>) =>
    setSections((prev) => prev.map((s, j) => (j === i ? ({ ...s, ...patch } as ThemeSection) : s)));
  const move = (i: number, dir: -1 | 1) =>
    setSections((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,440px)_1fr]">
      <form onSubmit={onSubmit} className="space-y-8">
        <input type="hidden" name="template" value={template} />
        <input type="hidden" name="sections" value={JSON.stringify(sections)} />

        <section>
          <h2 className="mb-3 font-semibold">Template</h2>
          <div className="grid grid-cols-3 gap-3">
            {TEMPLATE_NAMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTemplate(t)}
                aria-pressed={template === t}
                className={`rounded-xl border-2 p-2 text-left transition ${
                  template === t ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <TemplateThumb template={t} />
                <span className="mt-2 block text-sm font-medium">{TEMPLATES[t].label}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-slate-500">{TEMPLATES[template].description}</p>
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="font-semibold">Banner photo</h2>
            <p className="text-sm text-slate-500">Shown in the welcome banner. A wide, bright photo of your products works best.</p>
          </div>
          <ImageUploader
            kind="branding"
            name="bannerUrl"
            initial={initial.bannerUrl ? [initial.bannerUrl] : []}
            max={1}
            label="Upload banner"
            onBusyChange={setUploading}
          />
        </section>

        <section>
          <h2 className="font-semibold">Homepage sections</h2>
          <p className="mb-3 text-sm text-slate-500">Switch sections on or off, put them in order, and change their text.</p>
          <ol className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {sections.map((s, i) => {
              const info = SECTION_INFO[s.type];
              const values = s as Partial<Record<Field, string>>;
              return (
                <li key={s.type} className={s.hidden ? "bg-slate-50" : ""}>
                  <div className="flex items-center gap-3 p-3">
                    <div className="flex flex-col">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${info.label} up`} className="px-1 text-xs leading-4 text-slate-400 hover:text-slate-900 disabled:invisible">
                        ▲
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === sections.length - 1} aria-label={`Move ${info.label} down`} className="px-1 text-xs leading-4 text-slate-400 hover:text-slate-900 disabled:invisible">
                        ▼
                      </button>
                    </div>
                    <button type="button" onClick={() => setOpen(open === i ? null : i)} className="min-w-0 flex-1 text-left">
                      <span className={`block text-sm font-medium ${s.hidden ? "text-slate-400" : ""}`}>{info.label}</span>
                      <span className="block truncate text-xs text-slate-500">{values.heading || info.description}</span>
                    </button>
                    <label className="relative inline-flex cursor-pointer items-center">
                      <input
                        type="checkbox"
                        checked={!s.hidden}
                        onChange={(e) => update(i, { hidden: !e.target.checked })}
                        className="peer sr-only"
                        aria-label={`Show ${info.label}`}
                      />
                      <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/40" />
                      <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
                    </label>
                  </div>
                  {open === i && (
                    <div className="space-y-3 border-t border-slate-100 bg-slate-50/50 p-4">
                      <p className="text-xs text-slate-500">{info.description}</p>
                      {info.fields.map((f) => (
                        <label key={f} className="block">
                          <span className="text-xs font-medium text-slate-700">{FIELD_LABELS[f]}</span>
                          <input
                            value={values[f] ?? ""}
                            onChange={(e) => update(i, { [f]: e.target.value })}
                            maxLength={f === "subheading" ? 160 : f === "ctaLabel" ? 30 : 80}
                            placeholder="Leave empty for the default"
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        {state.error && <Alert tone="error">{state.error}</Alert>}
        {state.ok && <Alert tone="success">{state.message}</Alert>}
        <Button type="submit" pending={pending} disabled={uploading} className="w-full">
          {uploading ? "Waiting for photo…" : "Save design"}
        </Button>
      </form>

      <div className="hidden xl:block">
        <div className="sticky top-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            <span className="ml-2 truncate">{previewUrl.replace(/^https?:\/\//, "")}</span>
            <span className="ml-auto">Preview · updates when you save</span>
          </div>
          <iframe key={previewKey} src={`${previewUrl}?preview=${previewKey}`} title="Shop preview" className="h-[75vh] w-full" />
        </div>
      </div>
    </div>
  );
}

/** Tiny wireframe so merchants can see the difference between templates at a glance. */
function TemplateThumb({ template }: { template: TemplateName }) {
  if (template === "bold") {
    return (
      <div className="aspect-4/3 space-y-1 overflow-hidden bg-white p-1">
        <div className="flex h-7 items-end bg-slate-800 p-1">
          <div className="h-1.5 w-3/4 bg-white" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2].map((k) => (
            <div key={k} className="aspect-square border border-slate-800 bg-slate-200" />
          ))}
        </div>
      </div>
    );
  }
  if (template === "minimal") {
    return (
      <div className="flex aspect-4/3 flex-col items-center space-y-1 overflow-hidden rounded bg-white p-1">
        <div className="mt-1 h-1 w-1/2 rounded bg-slate-400" />
        <div className="h-1 w-1/3 rounded bg-slate-200" />
        <div className="grid w-full grid-cols-2 gap-1.5 pt-1">
          {[0, 1].map((k) => (
            <div key={k} className="aspect-square rounded-sm bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="aspect-4/3 space-y-1 overflow-hidden rounded-lg bg-white p-1">
      <div className="flex h-7 items-center gap-1 rounded-md bg-slate-100 p-1">
        <div className="h-1.5 w-1/2 rounded bg-slate-400" />
        <div className="ml-auto h-5 w-5 rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-3 gap-1">
        {[0, 1, 2].map((k) => (
          <div key={k} className="aspect-square rounded-md bg-slate-200" />
        ))}
      </div>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { getUploadTicket } from "@/app/app/catalog-actions";
import { imageUrl, type UploadKind } from "@/lib/images";

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Uploads photos straight from the merchant's device to Cloudinary (with a
 * signed ticket from our server), then keeps the resulting URLs in hidden
 * inputs named `name`, so the surrounding <form> submits them like any field.
 */
export function ImageUploader({
  kind,
  name,
  initial,
  max,
  onBusyChange,
  label = "Add photos",
}: {
  kind: UploadKind;
  name: string;
  initial: string[];
  max: number;
  onBusyChange?: (busy: boolean) => void;
  label?: string;
}) {
  const [urls, setUrls] = useState(initial);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const slotsLeft = max - urls.length;

  async function upload(files: File[]) {
    setError(null);
    const picked = files.slice(0, slotsLeft);
    if (files.length > slotsLeft) setError(`Only ${max} photo${max === 1 ? "" : "s"} allowed — extra ones were skipped.`);
    if (picked.length === 0) return;

    onBusyChange?.(true);
    setProgress({ done: 0, total: picked.length });
    for (const [i, file] of picked.entries()) {
      try {
        if (!file.type.startsWith("image/")) throw new Error(`“${file.name}” isn't a photo.`);
        if (file.size > MAX_BYTES) throw new Error(`“${file.name}” is over 10 MB. Try a smaller photo.`);

        const ticket = await getUploadTicket(kind);
        if ("error" in ticket) throw new Error(ticket.error);

        const body = new FormData();
        for (const [k, v] of Object.entries(ticket.fields)) body.append(k, v);
        body.append("file", file);
        const res = await fetch(ticket.url, { method: "POST", body });
        const json = (await res.json().catch(() => ({}))) as { secure_url?: string; error?: { message?: string } };
        if (!res.ok || !json.secure_url) throw new Error(json.error?.message ?? "Upload failed. Check your connection and try again.");

        const uploaded = json.secure_url;
        setUrls((prev) => (max === 1 ? [uploaded] : [...prev, uploaded]));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
      }
      setProgress({ done: i + 1, total: picked.length });
    }
    setProgress(null);
    onBusyChange?.(false);
  }

  const remove = (url: string) => setUrls((prev) => prev.filter((u) => u !== url));
  const makeCover = (url: string) => setUrls((prev) => [url, ...prev.filter((u) => u !== url)]);

  return (
    <div className="space-y-3">
      {urls.map((u) => (
        <input key={u} type="hidden" name={name} value={u} />
      ))}

      <div className="flex flex-wrap gap-3">
        {urls.map((u, i) => (
          <figure key={u} className="group relative h-24 w-24 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl(u, 192)} alt="" className="h-full w-full object-cover" />
            {max > 1 && i === 0 && (
              <figcaption className="absolute bottom-0 inset-x-0 bg-black/60 py-0.5 text-center text-[10px] font-medium text-white">
                Cover
              </figcaption>
            )}
            <div className="absolute right-1 top-1 flex gap-1">
              {max > 1 && i > 0 && (
                <button
                  type="button"
                  onClick={() => makeCover(u)}
                  title="Make this the cover photo"
                  className="rounded-md bg-white/90 px-1.5 text-xs shadow hover:bg-white"
                >
                  ★
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(u)}
                aria-label="Remove photo"
                className="rounded-md bg-white/90 px-1.5 text-xs shadow hover:bg-white"
              >
                ✕
              </button>
            </div>
          </figure>
        ))}

        {slotsLeft > 0 || max === 1 ? (
          <button
            type="button"
            disabled={!!progress}
            onClick={() => fileInput.current?.click()}
            className="grid h-24 w-24 place-items-center rounded-xl border-2 border-dashed border-slate-300 text-center text-xs text-slate-500 transition hover:border-emerald-500 hover:text-emerald-700 disabled:opacity-60"
          >
            {progress ? (
              <span>
                <span className="mx-auto mb-1 block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                {Math.min(progress.done + 1, progress.total)} of {progress.total}
              </span>
            ) : (
              <span>
                <span className="block text-2xl leading-none">+</span>
                {max === 1 && urls.length ? "Replace" : label}
              </span>
            )}
          </button>
        ) : null}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple={max > 1}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        data-testid={`${name}-file`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void upload(files);
        }}
      />

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

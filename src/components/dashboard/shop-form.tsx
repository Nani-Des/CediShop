"use client";

import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { checkSlugAvailability, createShop, updateShop } from "@/app/app/actions";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui/form";
import { ROOT_DOMAIN } from "@/lib/platform";
import {
  buildThemeColors,
  FONT_LABELS,
  FONT_NAMES,
  PALETTE_NAMES,
  PALETTES,
  themeStyle,
  type PaletteName,
  type ThemeFont,
} from "@/lib/theme";
import { SHOP_CATEGORIES, slugify, type FormState } from "@/lib/validation";

export type ShopFormValues = {
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string;
  contactPhone: string;
  whatsapp: string;
  location: string;
  palette: PaletteName;
  primaryColor: string;
  font: ThemeFont;
};

const BRAND_SWATCHES = ["#0f766e", "#b45309", "#be123c", "#7c3aed", "#1d4ed8", "#111111", "#ca8a04", "#15803d"];

type SlugStatus = "idle" | "checking" | "available" | "taken" | "invalid";

export function ShopForm({ mode, initial }: { mode: "create" | "edit"; initial: ShopFormValues }) {
  const [state, formAction, pending] = useActionState(mode === "create" ? createShop : updateShop, {} as FormState);
  const [, startTransition] = useTransition();
  const [v, setV] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [slugCheck, setSlugCheck] = useState<{ slug: string; status: SlugStatus }>({ slug: "", status: "idle" });
  const slugStatus: SlugStatus = !v.slug ? "idle" : slugCheck.slug === v.slug ? slugCheck.status : "checking";
  const e = state.fieldErrors ?? {};

  const set = <K extends keyof ShopFormValues>(key: K, value: ShopFormValues[K]) =>
    setV((prev) => ({
      ...prev,
      [key]: value,
      // Suggest a web address from the shop name until the merchant edits it.
      ...(key === "name" && !slugTouched ? { slug: slugify(String(value)) } : {}),
    }));

  // Live availability check for the web address (create mode only).
  useEffect(() => {
    if (mode !== "create" || !v.slug) return;
    const slug = v.slug;
    const timer = setTimeout(async () => {
      const res = await checkSlugAvailability(slug);
      setSlugCheck({ slug, status: res.available ? "available" : res.reason === "taken" ? "taken" : "invalid" });
    }, 400);
    return () => clearTimeout(timer);
  }, [mode, v.slug]);

  // Submit without React's automatic form reset, so controlled fields keep their values.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  const slugHint = {
    idle: "This is your shop's web address. You can connect your own .com later.",
    checking: "Checking…",
    available: "✓ Available",
    taken: "✗ Already taken — try another.",
    invalid: "Use 3–32 lowercase letters, numbers or hyphens.",
  }[slugStatus];

  return (
    <form onSubmit={onSubmit} className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-10">
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

        <fieldset className="space-y-5">
          <legend className="mb-4 text-lg font-semibold">Shop details</legend>
          <Field label="Shop name" name="name" errors={e.name}>
            <Input name="name" value={v.name} onChange={(ev) => set("name", ev.target.value)} invalid={!!e.name} required />
          </Field>

          {mode === "create" ? (
            <Field
              label="Web address"
              name="slug"
              errors={e.slug ?? (slugStatus === "taken" ? ["Already taken — try another."] : undefined)}
              hint={<span className={slugStatus === "available" ? "text-emerald-700" : ""}>{slugHint}</span>}
            >
              <div className="flex items-stretch overflow-hidden rounded-lg border border-slate-300 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
                <input
                  id="slug"
                  name="slug"
                  value={v.slug}
                  onChange={(ev) => {
                    setSlugTouched(true);
                    set("slug", ev.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                  }}
                  className="min-w-0 flex-1 px-3 py-2 outline-none"
                  required
                />
                <span className="flex items-center bg-slate-50 px-3 text-sm text-slate-500">.{ROOT_DOMAIN}</span>
              </div>
            </Field>
          ) : (
            <Field label="Web address" name="slug" hint="Changing your address would break links you've shared, so it's fixed for now.">
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">
                {v.slug}.{ROOT_DOMAIN}
              </p>
            </Field>
          )}

          <Field label="Tagline" name="tagline" errors={e.tagline} hint="One line that says what you sell.">
            <Input
              name="tagline"
              value={v.tagline}
              onChange={(ev) => set("tagline", ev.target.value)}
              placeholder="Fresh pastries, delivered to your hall"
              invalid={!!e.tagline}
            />
          </Field>
          <Field label="What do you sell?" name="category" errors={e.category}>
            <Select name="category" value={v.category} onChange={(ev) => set("category", ev.target.value)} required>
              <option value="" disabled>
                Choose a category
              </option>
              {Object.entries(SHOP_CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="About your shop" name="description" errors={e.description} hint="Shown in the About section of your shop.">
            <Textarea
              name="description"
              rows={4}
              value={v.description}
              onChange={(ev) => set("description", ev.target.value)}
              invalid={!!e.description}
            />
          </Field>
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="mb-4 text-lg font-semibold">Contact</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Phone" name="contactPhone" errors={e.contactPhone} hint="Shown to customers.">
              <Input
                name="contactPhone"
                type="tel"
                placeholder="024 123 4567"
                value={v.contactPhone}
                onChange={(ev) => set("contactPhone", ev.target.value)}
                invalid={!!e.contactPhone}
                required
              />
            </Field>
            <Field label="WhatsApp (optional)" name="whatsapp" errors={e.whatsapp} hint="Customers can order through WhatsApp.">
              <Input
                name="whatsapp"
                type="tel"
                placeholder="024 123 4567"
                value={v.whatsapp}
                onChange={(ev) => set("whatsapp", ev.target.value)}
                invalid={!!e.whatsapp}
              />
            </Field>
          </div>
          <Field label="Location (optional)" name="location" errors={e.location}>
            <Input
              name="location"
              placeholder="e.g. Commonwealth Hall, University of Ghana"
              value={v.location}
              onChange={(ev) => set("location", ev.target.value)}
            />
          </Field>
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="mb-4 text-lg font-semibold">Look & feel</legend>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-800">Background</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PALETTE_NAMES.map((p) => (
                <label
                  key={p}
                  className={`cursor-pointer rounded-xl border-2 p-2 text-center text-sm transition ${
                    v.palette === p ? "border-emerald-500" : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="palette"
                    value={p}
                    checked={v.palette === p}
                    onChange={() => set("palette", p)}
                    className="sr-only"
                  />
                  <span
                    className="mb-2 block h-10 rounded-lg border border-black/5"
                    style={{ background: `linear-gradient(135deg, ${PALETTES[p].background} 50%, ${PALETTES[p].surface} 50%)` }}
                  />
                  {PALETTES[p].label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-800">Brand colour</p>
            <div className="flex flex-wrap items-center gap-2">
              {BRAND_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Use colour ${c}`}
                  onClick={() => set("primaryColor", c)}
                  className={`h-9 w-9 rounded-full ring-offset-2 transition ${v.primaryColor === c ? "ring-2 ring-slate-900" : ""}`}
                  style={{ background: c }}
                />
              ))}
              <label className="ml-2 flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="color"
                  name="primaryColor"
                  value={v.primaryColor}
                  onChange={(ev) => set("primaryColor", ev.target.value)}
                  className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                />
                Custom
              </label>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-800">Font style</p>
            <div className="grid grid-cols-3 gap-3">
              {FONT_NAMES.map((f) => (
                <label
                  key={f}
                  className={`cursor-pointer rounded-xl border-2 px-3 py-3 text-center transition ${
                    v.font === f ? "border-emerald-500" : "border-slate-200 hover:border-slate-300"
                  }`}
                  style={themeStyle(null, f)}
                >
                  <input type="radio" name="font" value={f} checked={v.font === f} onChange={() => set("font", f)} className="sr-only" />
                  <span className="block text-xl font-store">Aa</span>
                  <span className="text-xs text-slate-500">{FONT_LABELS[f]}</span>
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        <Button pending={pending} disabled={mode === "create" && slugStatus === "taken"} className="w-full sm:w-auto">
          {mode === "create" ? "Create my shop" : "Save changes"}
        </Button>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-2 text-sm font-medium text-slate-500">Live preview</p>
        <ShopPreview values={v} />
      </aside>
    </form>
  );
}

function ShopPreview({ values }: { values: ShopFormValues }) {
  const colors = buildThemeColors(values.palette, values.primaryColor);
  const name = values.name || "Your shop";
  return (
    <div
      style={themeStyle(colors, values.font)}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-store-bg font-store text-store-fg shadow-lg"
    >
      <div className="flex items-center gap-2 border-b border-store-muted/15 px-4 py-3">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-store-primary text-xs font-bold text-store-primary-fg">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="truncate font-semibold">{name}</span>
      </div>
      <div className="bg-store-surface px-4 py-8">
        <p className="text-2xl font-bold leading-tight">{name}</p>
        <p className="mt-1 text-sm text-store-muted">{values.tagline || "Your tagline goes here"}</p>
        <span className="mt-4 inline-block rounded-full bg-store-primary px-4 py-2 text-sm font-medium text-store-primary-fg">
          Shop now
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 p-4">
        {["Product one", "Product two"].map((p) => (
          <div key={p}>
            <div className="aspect-square rounded-xl bg-linear-to-br from-store-surface to-store-primary/25" />
            <p className="mt-2 text-sm">{p}</p>
            <p className="text-sm font-semibold">GH₵25.00</p>
          </div>
        ))}
      </div>
      <p className="truncate border-t border-store-muted/15 px-4 py-2 text-center text-xs text-store-muted">
        {values.slug || "yourshop"}.{ROOT_DOMAIN}
      </p>
    </div>
  );
}

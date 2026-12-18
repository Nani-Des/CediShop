"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { saveProduct } from "@/app/app/catalog-actions";
import { ImageUploader } from "@/components/dashboard/image-uploader";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui/form";
import { DURATIONS, durationLabel, SERVICE_LOCATIONS, type ServiceLocation } from "@/lib/booking";
import { MAX_PRODUCT_IMAGES, type FormState } from "@/lib/validation";

export type ProductFormValues = {
  id?: string;
  name: string;
  description: string;
  type: "good" | "service";
  price: string;
  compareAtPrice: string;
  trackStock: boolean;
  stock: string;
  durationMinutes: number;
  serviceLocation: ServiceLocation;
  categoryId: string;
  images: string[];
  isActive: boolean;
  isFeatured: boolean;
};

export function ProductForm({
  initial,
  categories,
}: {
  initial: ProductFormValues;
  categories: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(saveProduct, {} as FormState);
  const [, startTransition] = useTransition();
  const [type, setType] = useState(initial.type);
  const [trackStock, setTrackStock] = useState(initial.trackStock);
  const [uploading, setUploading] = useState(false);
  const e = state.fieldErrors ?? {};

  // Submit without React's automatic form reset, so fields keep what was typed if there's an error.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}

      <div className="space-y-6">
        {state.error && <Alert tone="error">{state.error}</Alert>}

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
          <Field label="Name" name="name" errors={e.name}>
            <Input name="name" defaultValue={initial.name} placeholder="e.g. Jollof rice with chicken" invalid={!!e.name} required />
          </Field>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium text-slate-800">What are you selling?</legend>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ["good", "A product", "Something you hand over or deliver"],
                  ["service", "A service", "Tutoring, braiding, photography…"],
                ] as const
              ).map(([value, title, hint]) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded-xl border p-3 text-sm transition ${
                    type === value ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20" : "border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="type"
                    value={value}
                    checked={type === value}
                    onChange={() => {
                      setType(value);
                      if (value === "service") setTrackStock(false);
                    }}
                    className="sr-only"
                  />
                  <span className="block font-medium">{title}</span>
                  <span className="text-xs text-slate-500">{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field label="Description" name="description" errors={e.description} hint="Size, ingredients, what's included, delivery time…">
            <Textarea name="description" rows={5} defaultValue={initial.description} invalid={!!e.description} />
          </Field>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="font-semibold">Photos</h2>
            <p className="text-sm text-slate-500">
              Up to {MAX_PRODUCT_IMAGES}. The first one is the cover. Clear, bright photos sell better.
            </p>
          </div>
          <ImageUploader kind="products" name="images" initial={initial.images} max={MAX_PRODUCT_IMAGES} onBusyChange={setUploading} />
          {e.images && <p className="text-sm text-red-600">{e.images[0]}</p>}
        </section>

        <section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:grid-cols-2">
          <Field label="Price (GH₵)" name="price" errors={e.price}>
            <Input name="price" inputMode="decimal" defaultValue={initial.price} placeholder="25.00" invalid={!!e.price} required />
          </Field>
          <Field label="Original price (GH₵)" name="compareAtPrice" errors={e.compareAtPrice} hint="Optional. Shows a crossed-out price for a sale.">
            <Input name="compareAtPrice" inputMode="decimal" defaultValue={initial.compareAtPrice} placeholder="30.00" invalid={!!e.compareAtPrice} />
          </Field>
        </section>

        {type === "good" && (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                name="trackStock"
                checked={trackStock}
                onChange={(ev) => setTrackStock(ev.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-600"
              />
              <span>
                <span className="block text-sm font-medium">Track how many I have</span>
                <span className="text-xs text-slate-500">Shows “Only 3 left” and “Sold out” on your shop. Leave off for made-to-order items.</span>
              </span>
            </label>
            {trackStock && (
              <Field label="Quantity in stock" name="stock" errors={e.stock}>
                <Input name="stock" inputMode="numeric" defaultValue={initial.stock} placeholder="10" className="max-w-40" invalid={!!e.stock} />
              </Field>
            )}
          </section>
        )}
        {type === "service" && (
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="font-semibold">Booking</h2>
              <p className="text-sm text-slate-500">
                Customers pick a free time, then you accept it. Set your opening hours in{" "}
                <Link href="/settings#bookings" className="text-emerald-700 hover:underline">
                  Settings
                </Link>
                .
              </p>
            </div>
            <Field label="How long does it take?" name="durationMinutes" errors={e.durationMinutes}>
              <Select name="durationMinutes" defaultValue={String(initial.durationMinutes)} className="max-w-52" invalid={!!e.durationMinutes}>
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {durationLabel(d)}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium text-slate-800">Where does it happen?</legend>
              {(Object.keys(SERVICE_LOCATIONS) as ServiceLocation[]).map((l) => (
                <label key={l} className="flex items-start gap-3">
                  <input type="radio" name="serviceLocation" value={l} defaultChecked={initial.serviceLocation === l} className="mt-1 h-4 w-4 accent-emerald-600" />
                  <span>
                    <span className="block text-sm font-medium">{SERVICE_LOCATIONS[l].title}</span>
                    <span className="text-xs text-slate-500">{SERVICE_LOCATIONS[l].hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </section>
        )}
        {(type !== "good" || !trackStock) && <input type="hidden" name="stock" value="" />}
      </div>

      <aside className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <Toggle name="isActive" defaultChecked={initial.isActive} title="Show on my shop" hint="Turn off to hide it without deleting." />
          <Toggle name="isFeatured" defaultChecked={initial.isFeatured} title="Feature it" hint="Appears in the Featured section at the top." />
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6">
          <Field label="Category" name="categoryId" errors={e.categoryId}>
            <Select name="categoryId" defaultValue={initial.categoryId} invalid={!!e.categoryId}>
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Link href="/products/categories" className="text-sm text-emerald-700 hover:underline">
            {categories.length ? "Manage categories" : "+ Create categories"}
          </Link>
        </section>

        <div className="flex flex-col gap-3">
          <Button type="submit" pending={pending} disabled={uploading}>
            {uploading ? "Waiting for photos…" : initial.id ? "Save changes" : "Add product"}
          </Button>
          <Link href="/products" className="text-center text-sm text-slate-500 hover:underline">
            Cancel
          </Link>
        </div>
      </aside>
    </form>
  );
}

function Toggle({ name, defaultChecked, title, hint }: { name: string; defaultChecked: boolean; title: string; hint: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 h-4 w-4 accent-emerald-600" />
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="text-xs text-slate-500">{hint}</span>
      </span>
    </label>
  );
}

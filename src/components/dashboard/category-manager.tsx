"use client";

import { useActionState, useState } from "react";
import { createCategory, deleteCategory, moveCategory, renameCategory } from "@/app/app/catalog-actions";
import { Alert, Button, Input } from "@/components/ui/form";
import type { CategoryRow } from "@/db/queries/catalog";
import type { FormState } from "@/lib/validation";

export function CategoryManager({ categories }: { categories: CategoryRow[] }) {
  const [state, addAction, pending] = useActionState(createCategory, {} as FormState);

  return (
    <div className="space-y-6">
      <form action={addAction} className="rounded-2xl border border-slate-200 bg-white p-5">
        <label htmlFor="name" className="text-sm font-medium">
          New category
        </label>
        <div className="mt-2 flex gap-2">
          <Input
            name="name"
            placeholder="e.g. Cakes"
            defaultValue={state.ok ? "" : state.values?.name}
            key={state.ok ? state.message : "draft"}
            invalid={!!state.fieldErrors?.name}
            className="flex-1"
          />
          <Button pending={pending}>Add</Button>
        </div>
        {state.fieldErrors?.name && <p className="mt-2 text-sm text-red-600">{state.fieldErrors.name[0]}</p>}
        {state.ok && <p className="mt-2 text-sm text-emerald-700">{state.message}</p>}
      </form>

      {categories.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-10 text-center text-slate-500">
          No categories yet. They&apos;re optional — add some once you have a few products.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {categories.map((c, i) => (
            <CategoryItem key={c.id} category={c} first={i === 0} last={i === categories.length - 1} />
          ))}
        </ul>
      )}
    </div>
  );
}

function CategoryItem({ category: c, first, last }: { category: CategoryRow; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, renameAction, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    const result = await renameCategory(prev, formData);
    if (result.ok) setEditing(false);
    return result;
  }, {} as FormState);

  if (editing) {
    return (
      <li className="p-4">
        <form action={renameAction} className="flex flex-wrap items-start gap-2">
          <input type="hidden" name="id" value={c.id} />
          <div className="min-w-0 flex-1">
            <Input name="name" defaultValue={state.values?.name ?? c.name} aria-label="Category name" autoFocus invalid={!!state.fieldErrors?.name} />
            {state.fieldErrors?.name && <p className="mt-1 text-sm text-red-600">{state.fieldErrors.name[0]}</p>}
            {state.error && <Alert tone="error">{state.error}</Alert>}
          </div>
          <Button pending={pending}>Save</Button>
          <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 p-4">
      <div className="flex flex-col">
        <MoveButton id={c.id} direction="up" disabled={first} />
        <MoveButton id={c.id} direction="down" disabled={last} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{c.name}</p>
        <p className="text-sm text-slate-500">
          {c.productCount} product{c.productCount === 1 ? "" : "s"}
        </p>
      </div>
      <button type="button" onClick={() => setEditing(true)} className="text-sm text-slate-600 hover:underline">
        Rename
      </button>
      <form
        action={deleteCategory}
        onSubmit={(e) => {
          const msg = c.productCount
            ? `Delete “${c.name}”? Its ${c.productCount} product(s) will stay, just without a category.`
            : `Delete “${c.name}”?`;
          if (!confirm(msg)) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={c.id} />
        <button className="text-sm text-red-600 hover:underline">Delete</button>
      </form>
    </li>
  );
}

function MoveButton({ id, direction, disabled }: { id: string; direction: "up" | "down"; disabled: boolean }) {
  return (
    <form action={moveCategory}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      <button
        disabled={disabled}
        aria-label={`Move ${direction}`}
        className="px-1 text-xs leading-4 text-slate-400 hover:text-slate-900 disabled:invisible"
      >
        {direction === "up" ? "▲" : "▼"}
      </button>
    </form>
  );
}

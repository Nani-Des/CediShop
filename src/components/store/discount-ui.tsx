"use client";

import { useState, useTransition } from "react";
import { applyDiscount } from "@/app/s/store-actions";
import { discountFor, type DiscountRule } from "@/lib/discounts";
import { formatMoney } from "@/lib/money";
import { fieldClass } from "./cart-ui";

/** The code in use and what it takes off, shared by checkout and booking. The server works it out again. */
export function useDiscount(subtotalMinor: number) {
  const [rule, setRule] = useState<DiscountRule | null>(null);
  return { rule, setRule, discountMinor: rule ? discountFor(rule, subtotalMinor) : 0 };
}

export function DiscountField({
  subtotalMinor,
  discount: { rule, setRule, discountMinor },
  error,
  errorCode,
}: {
  subtotalMinor: number;
  discount: ReturnType<typeof useDiscount>;
  /** From placing the order, e.g. the code was used up in the meantime. */
  error?: string;
  /** The code that error is about, so it goes away with the next code. */
  errorCode?: string;
}) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [checking, startTransition] = useTransition();

  function apply() {
    if (!draft.trim()) return;
    startTransition(async () => {
      const result = await applyDiscount(draft, subtotalMinor);
      if ("error" in result) return setProblem(result.error);
      setProblem(null);
      setRule(result.rule);
      setDraft("");
    });
  }

  if (rule) {
    return (
      <div className="space-y-1 text-sm">
        {/* Below the minimum spend the code does nothing, so it isn't sent. */}
        {discountMinor > 0 && <input type="hidden" name="code" value={rule.code} />}
        <p className="flex items-center justify-between gap-3">
          <span>
            Code <strong>{rule.code}</strong>
          </span>
          <button type="button" onClick={() => setRule(null)} className="text-store-muted underline">
            Remove
          </button>
        </p>
        {error && errorCode === rule.code ? (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        ) : (
          subtotalMinor < rule.minSubtotalMinor && <p className="text-store-muted">Spend {formatMoney(rule.minSubtotalMinor)} or more to use this code.</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor="discount-code" className="block text-sm font-medium">
        Discount code
      </label>
      <div className="flex gap-2">
        {/* Not in the form data: only an applied code counts, so the customer always sees the final total first. */}
        <input
          id="discount-code"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            apply();
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={`${fieldClass} min-w-0 uppercase`}
        />
        <button type="button" onClick={apply} disabled={checking || !draft.trim()} className="shrink-0 px-3 font-medium text-store-primary disabled:opacity-50">
          {checking ? "Checking…" : "Apply"}
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-red-600">
          {problem}
        </p>
      )}
    </div>
  );
}

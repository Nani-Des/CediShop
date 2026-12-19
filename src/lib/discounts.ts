import { formatMoney } from "./money";

/** Discount code rules, kept free of I/O: the browser shows the same numbers the server charges. */

export type DiscountKind = "percent" | "amount";
export type DiscountRule = {
  code: string;
  kind: DiscountKind;
  /** Percent (1–100), or pesewas off. */
  value: number;
  minSubtotalMinor: number;
};

/** "summer 10" → "SUMMER10". Codes are stored and compared in this form. */
export const normalizeCode = (input: string) => input.replace(/\s+/g, "").toUpperCase();
export const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/;

/** What the code takes off, in pesewas. Items only: delivery is never discounted. */
export function discountFor(rule: Pick<DiscountRule, "kind" | "value" | "minSubtotalMinor">, subtotalMinor: number) {
  if (subtotalMinor < rule.minSubtotalMinor) return 0;
  return rule.kind === "percent" ? Math.floor((subtotalMinor * rule.value) / 100) : Math.min(rule.value, subtotalMinor);
}

export function describeDiscount(rule: Pick<DiscountRule, "kind" | "value">) {
  return rule.kind === "percent" ? `${rule.value}% off` : `${formatMoney(rule.value)} off`;
}

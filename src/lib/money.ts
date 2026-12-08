const cedi = new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" });

/** 1250 → "GH₵12.50". All prices are stored as integers in pesewas. */
export function formatMoney(minor: number) {
  return cedi.format(minor / 100);
}

/**
 * What a merchant types → pesewas. Accepts "12", "12.5", "12.50", "1,200",
 * "GH₵ 25", "GHS 25". Returns null for anything else (negatives, 3 decimals…).
 */
export function parseCedis(input: string): number | null {
  const cleaned = input.trim().replace(/^(gh₵|ghs|gh¢|₵|¢)\s*/i, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  // Integer maths only — no floating-point rounding surprises.
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** 1250 → "12.50", for pre-filling a price input. */
export function toCedisInput(minor: number | null | undefined) {
  if (minor == null) return "";
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

const accra = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Accra" });

/** "8 Dec 2026, 14:05" in Ghana time, whatever timezone the server runs in. */
export function formatDateTime(d: Date | string) {
  return accra.format(new Date(d));
}

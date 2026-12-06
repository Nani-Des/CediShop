const cedi = new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" });

/** 1250 → "GH₵12.50". All prices are stored as integers in pesewas. */
export function formatMoney(minor: number) {
  return cedi.format(minor / 100);
}

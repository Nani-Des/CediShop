/** Periods on the Sales page. Pure date maths; Ghana is on UTC all year. */

export type SalesRange = "7d" | "30d" | "13w" | "12m";
type Bucket = "day" | "week" | "month";

export const SALES_RANGES: Record<SalesRange, { label: string; bucket: Bucket; count: number; pro: boolean }> = {
  "7d": { label: "7 days", bucket: "day", count: 7, pro: false },
  "30d": { label: "30 days", bucket: "day", count: 30, pro: true },
  "13w": { label: "3 months", bucket: "week", count: 13, pro: true },
  "12m": { label: "12 months", bucket: "month", count: 12, pro: true },
};
export const isSalesRange = (v: unknown): v is SalesRange => typeof v === "string" && Object.hasOwn(SALES_RANGES, v);

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const format = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** Moves by whole buckets. */
function shift(d: Date, bucket: Bucket, n: number) {
  const x = new Date(d);
  if (bucket === "month") x.setUTCMonth(x.getUTCMonth() + n);
  else x.setUTCDate(x.getUTCDate() + n * (bucket === "week" ? 7 : 1));
  return x;
}

/**
 * The columns of the chart, oldest first, ending with the current (unfinished)
 * day, week (from Monday) or month. `previous` is the period before, cut off at
 * the same point, so a half-finished month isn't compared with a whole one.
 */
export function salesPeriod(range: SalesRange, now = new Date()) {
  const { bucket, count } = SALES_RANGES[range];
  const current = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), bucket === "month" ? 1 : now.getUTCDate()));
  if (bucket === "week") current.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7));

  const buckets = Array.from({ length: count }, (_, i) => {
    const start = shift(current, bucket, i - count + 1);
    const short = bucket === "month" ? format(start, { month: "short" }) : format(start, { day: "numeric", month: "short" });
    const full =
      bucket === "month"
        ? format(start, { month: "long", year: "numeric" })
        : bucket === "week"
          ? `Week of ${format(start, { day: "numeric", month: "short" })}`
          : format(start, { weekday: "short", day: "numeric", month: "short" });
    return { key: dayKey(start), short, full };
  });
  const from = shift(current, bucket, 1 - count);
  return { bucket, buckets, from, previous: { from: shift(from, bucket, -count), to: new Date(Math.min(shift(now, bucket, -count).getTime(), from.getTime())) } };
}

/** Change in percent, or null when there is nothing to compare with. */
export function percentChange(now: number, before: number) {
  return before > 0 ? Math.round(((now - before) / before) * 100) : null;
}

/** A round number at or above the highest column: 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m >= value) ?? 10 * power;
}

"use client";

import { useState } from "react";
import { niceMax } from "@/lib/analytics";
import { formatMoney } from "@/lib/money";

type Column = { key: string; short: string; full: string; orders: number; valueMinor: number };

const orderCount = (n: number) => `${n} order${n === 1 ? "" : "s"}`;
/** Axis labels: whole cedis, without the ".00". */
const axisMoney = (minor: number) => formatMoney(minor).replace(/\.00$/, "");

/** One column per day, week or month. Hover, tap or tab to a column for its numbers; the table holds them all. */
export function SalesChart({ columns, title }: { columns: Column[]; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...columns.map((c) => c.valueMinor)));
  // 4 dates fit under the chart on a phone, 7 on wider screens. The latest is always labelled.
  const labelled = (i: number, labels: number) => (columns.length - 1 - i) % Math.ceil(columns.length / labels) === 0;
  const shown = active === null ? null : columns[active];
  // Keep the tooltip inside the plot at both ends.
  const at = active === null ? 0 : Math.min(Math.max(((active + 0.5) / columns.length) * 100, 14), 86);

  return (
    <figure className="space-y-3">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 text-xs text-slate-500">
        <div aria-hidden className="flex h-48 flex-col items-end justify-between tabular-nums [&>span]:-my-2">
          <span>{axisMoney(max)}</span>
          <span>{axisMoney(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="relative h-48" onPointerLeave={() => setActive(null)}>
          <span aria-hidden className="absolute inset-x-0 top-0 border-t border-slate-100" />
          <span aria-hidden className="absolute inset-x-0 top-1/2 border-t border-slate-100" />
          <div className="absolute inset-0 flex border-b border-slate-300">
            {columns.map((c, i) => (
              // The whole column height reacts, not just the bar, so small days are easy to hit.
              <button
                key={c.key}
                type="button"
                aria-label={`${c.full}: ${formatMoney(c.valueMinor)}, ${orderCount(c.orders)}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
                className="flex h-full min-w-0 flex-1 cursor-default items-end justify-center px-px outline-none focus-visible:bg-slate-100"
              >
                <span
                  className={`block w-full max-w-6 rounded-t ${active === i ? "bg-emerald-800" : "bg-emerald-600"}`}
                  style={{ height: `${(c.valueMinor / max) * 100}%`, minHeight: c.valueMinor > 0 ? 2 : 0 }}
                />
              </button>
            ))}
          </div>
          {shown && (
            <div
              aria-hidden
              data-tooltip
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-center shadow-md"
              style={{ left: `${at}%` }}
            >
              <span className="block text-sm font-semibold text-slate-900">{formatMoney(shown.valueMinor)}</span>
              <span className="block">{shown.full}</span>
              <span className="block">{orderCount(shown.orders)}</span>
            </div>
          )}
        </div>
        <div />
        <div aria-hidden className="flex pt-2">
          {columns.map((c, i) => (
            <span key={c.key} className="relative h-4 min-w-0 flex-1">
              <span className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap ${labelled(i, 4) ? "" : "max-sm:hidden"} ${labelled(i, 7) ? "" : "sm:hidden"}`}>
                {c.short}
              </span>
            </span>
          ))}
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-slate-600">Show as a table</summary>
        <table className="mt-3 w-full text-left">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th scope="col" className="py-2 font-medium">Period</th>
              <th scope="col" className="py-2 text-right font-medium">Orders</th>
              <th scope="col" className="py-2 text-right font-medium">Sales</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {columns.map((c) => (
              <tr key={c.key}>
                <th scope="row" className="py-2 font-normal">{c.full}</th>
                <td className="py-2 text-right">{c.orders}</td>
                <td className="py-2 text-right">{formatMoney(c.valueMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

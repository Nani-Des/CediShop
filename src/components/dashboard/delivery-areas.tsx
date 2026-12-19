"use client";

import { useState } from "react";
import { Input } from "@/components/ui/form";
import { MAX_ZONES, type DeliveryZone } from "@/lib/fulfillment";
import { toCedisInput } from "@/lib/money";

/** The list of areas and prices in Settings → Delivery. Sent as JSON in one hidden field. */
export function DeliveryAreas({ initial, error }: { initial: DeliveryZone[]; error?: string }) {
  const [rows, setRows] = useState(() =>
    (initial.length ? initial : [{ name: "", feeMinor: null }]).map((z, i) => ({ id: i, name: z.name, fee: toCedisInput(z.feeMinor) })),
  );
  const update = (id: number, patch: { name?: string; fee?: string }) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  // Rows left completely empty are ignored.
  const filled = rows.filter((r) => r.name.trim() || r.fee.trim());

  return (
    <div className="space-y-2">
      <input type="hidden" name="zones" value={JSON.stringify(filled.map(({ name, fee }) => ({ name, fee })))} />
      <div className="grid grid-cols-[1fr_6rem_auto] gap-2 text-xs text-slate-500">
        <span>Area</span>
        <span>Fee (GH₵)</span>
      </div>
      {rows.map((r, i) => (
        <div key={r.id} className="grid grid-cols-[1fr_6rem_auto] items-center gap-2">
          <Input id={`area-${r.id}`} aria-label={`Area ${i + 1}`} placeholder="e.g. Madina" value={r.name} onChange={(e) => update(r.id, { name: e.target.value })} maxLength={60} />
          <Input id={`fee-${r.id}`} aria-label={`Fee for area ${i + 1}`} inputMode="decimal" placeholder="Free" value={r.fee} onChange={(e) => update(r.id, { fee: e.target.value })} />
          <button
            type="button"
            onClick={() => setRows(rows.filter((x) => x.id !== r.id))}
            disabled={rows.length === 1}
            aria-label={`Remove ${r.name || `area ${i + 1}`}`}
            className="px-2 text-slate-500 hover:text-red-600 disabled:opacity-30"
          >
            ✕
          </button>
        </div>
      ))}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="button"
        onClick={() => setRows([...rows, { id: Math.max(...rows.map((r) => r.id)) + 1, name: "", fee: "" }])}
        disabled={rows.length >= MAX_ZONES}
        className="text-sm font-medium text-emerald-700 hover:underline disabled:opacity-40"
      >
        Add an area
      </button>
    </div>
  );
}

"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { updateBookingSettings } from "@/app/app/actions";
import { Alert, Button, Field, Input } from "@/components/ui/form";
import { DAY_NAMES, formatDay, type BookingSettings } from "@/lib/booking";
import type { FormState } from "@/lib/validation";

const timeInput = "h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm outline-none focus:border-emerald-500";
// Monday first, the way people read a week. Values are the Sunday-first indexes.
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** Settings → Bookings: opening hours, capacity and how far ahead people can book. */
export function BookingSettingsForm({ initial, today }: { initial: BookingSettings; today: string }) {
  const [state, formAction, pending] = useActionState(updateBookingSettings, {} as FormState);
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(initial.hours.map(Boolean));
  const [daysOff, setDaysOff] = useState(initial.daysOff.filter((d) => d >= today));
  const [newDay, setNewDay] = useState("");
  const e = state.fieldErrors ?? {};

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  function addDayOff() {
    if (newDay >= today && !daysOff.includes(newDay)) setDaysOff([...daysOff, newDay].sort());
    setNewDay("");
  }

  return (
    <form id="bookings" onSubmit={onSubmit} noValidate className="scroll-mt-6 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Bookings</h2>
        <p className="text-sm text-slate-500">When customers can book your services. Changes don&apos;t affect bookings you already have.</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-slate-800">Opening hours</legend>
          {WEEK.map((i) => (
            <div key={i} className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1">
              <label className="flex w-32 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  name={`day${i}`}
                  checked={open[i]}
                  onChange={(ev) => setOpen(open.map((v, j) => (j === i ? ev.target.checked : v)))}
                  className="h-4 w-4 accent-emerald-600"
                />
                {DAY_NAMES[i]}
              </label>
              {open[i] ? (
                <span className="flex items-center gap-2 text-sm text-slate-500">
                  <input type="time" name={`open${i}`} defaultValue={initial.hours[i]?.open ?? "09:00"} aria-label={`${DAY_NAMES[i]} opens`} className={timeInput} />
                  to
                  <input type="time" name={`close${i}`} defaultValue={initial.hours[i]?.close ?? "17:00"} aria-label={`${DAY_NAMES[i]} closes`} className={timeInput} />
                </span>
              ) : (
                <span className="text-sm text-slate-400">Closed</span>
              )}
            </div>
          ))}
          {e.hours && <p className="text-sm text-red-600">{e.hours[0]}</p>}
        </fieldset>

        <div className="space-y-5">
          <Field label="Customers at the same time" name="capacity" errors={e.capacity} hint="1 if you work alone. More if you have helpers or teach groups.">
            <Input name="capacity" inputMode="numeric" defaultValue={String(initial.capacity)} className="max-w-28" invalid={!!e.capacity} />
          </Field>
          <Field label="Notice you need (hours)" name="noticeHours" errors={e.noticeHours} hint="With 2, nobody can book a time less than 2 hours away.">
            <Input name="noticeHours" inputMode="numeric" defaultValue={String(initial.noticeHours)} className="max-w-28" invalid={!!e.noticeHours} />
          </Field>
          <Field label="How far ahead people can book (days)" name="horizonDays" errors={e.horizonDays}>
            <Input name="horizonDays" inputMode="numeric" defaultValue={String(initial.horizonDays)} className="max-w-28" invalid={!!e.horizonDays} />
          </Field>

          <div className="space-y-2">
            <label htmlFor="newDayOff" className="block text-sm font-medium text-slate-800">
              Days off
            </label>
            <div className="flex gap-2">
              <input id="newDayOff" type="date" min={today} value={newDay} onChange={(ev) => setNewDay(ev.target.value)} className={timeInput} />
              <button type="button" onClick={addDayOff} disabled={!newDay} className="text-sm font-medium text-emerald-700 hover:underline disabled:opacity-40">
                Add day off
              </button>
            </div>
            <input type="hidden" name="daysOff" value={daysOff.join(",")} />
            {daysOff.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {daysOff.map((d) => (
                  <li key={d} className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm">
                    {formatDay(d)}
                    <button
                      type="button"
                      onClick={() => setDaysOff(daysOff.filter((x) => x !== d))}
                      aria-label={`Remove ${formatDay(d)}`}
                      className="text-slate-500 hover:text-red-600"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Button pending={pending} variant="secondary">
        Save booking settings
      </Button>
    </form>
  );
}

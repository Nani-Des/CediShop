/**
 * Booking rules, kept free of I/O so they're easy to test.
 *
 * All times are Ghana time. Ghana is on UTC all year (no daylight saving), so
 * "10:00 at the shop" is simply 10:00 UTC. A time is written "2026-12-19T10:00".
 */

export type DayHours = { open: string; close: string } | null;

/** Stored on tenants.booking. Edited in Settings → Bookings. */
export type BookingSettings = {
  /** Opening hours per weekday, Sunday first (like Date#getUTCDay). null = closed. */
  hours: DayHours[];
  /** How many customers the shop can serve at the same time. */
  capacity: number;
  /** Earliest a customer can book: this many hours from now. */
  noticeHours: number;
  /** How many days ahead customers can book. */
  horizonDays: number;
  /** Dates the shop is closed, "YYYY-MM-DD". */
  daysOff: string[];
};

const WEEKDAY: DayHours = { open: "09:00", close: "17:00" };
export const DEFAULT_BOOKING: BookingSettings = {
  hours: [null, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY],
  capacity: 1,
  noticeHours: 2,
  horizonDays: 30,
  daysOff: [],
};

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Start times are offered every 30 minutes from opening. */
export const SLOT_STEP_MINUTES = 30;
export const DEFAULT_DURATION = 60;
export const DURATIONS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];

export type ServiceLocation = "shop" | "customer" | "online";
export const SERVICE_LOCATIONS: Record<ServiceLocation, { title: string; hint: string }> = {
  shop: { title: "At my shop", hint: "The customer comes to you" },
  customer: { title: "At the customer's place", hint: "You go to them; we ask for the address" },
  online: { title: "Online", hint: "A call or video; you send the link" },
};

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** "YYYY-MM-DD" in Ghana. */
export const dateKey = (d: Date) => d.toISOString().slice(0, 10);
/** "2026-12-19T10:00" → Date. */
export const parseSlot = (slot: string) => new Date(`${slot}:00Z`);

/** False for dates that don't exist, like "2026-02-30T10:00". */
export function isRealSlot(slot: string) {
  const d = parseSlot(slot);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(slot);
}

/** "90" → "1 hr 30 min". */
export function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** "Sat 19 Dec". Plain characters only, so it's safe in an SMS. */
export function formatDay(date: string | Date) {
  const d = typeof date === "string" ? new Date(`${date}T00:00:00Z`) : date;
  return `${DAY_NAMES[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
export const formatTime = (d: Date) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
/** "Sat 19 Dec, 10:00". */
export const formatWhen = (d: Date) => `${formatDay(d)}, ${formatTime(d)}`;

export type Interval = { start: Date; end: Date };

/** The most bookings running at the same moment at any point in [start, end). */
export function peakOverlap(busy: Interval[], start: Date, end: Date) {
  const overlapping = busy.filter((b) => b.start < end && b.end > start);
  // The count only rises when a booking begins, so those moments are enough.
  const moments = [start, ...overlapping.map((b) => b.start).filter((s) => s > start)];
  return Math.max(0, ...moments.map((m) => overlapping.filter((b) => b.start <= m && b.end > m).length));
}

export function hasRoom(busy: Interval[], start: Date, durationMinutes: number, capacity: number) {
  return peakOverlap(busy, start, new Date(start.getTime() + durationMinutes * 60_000)) < capacity;
}

/** Free start times ("10:00") on one date. */
export function timesForDay(s: BookingSettings, date: string, durationMinutes: number, busy: Interval[], now: Date): string[] {
  const hours = s.hours[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (!hours || s.daysOff.includes(date)) return [];
  const earliest = now.getTime() + s.noticeHours * 3_600_000;
  const times: string[] = [];
  for (let m = toMinutes(hours.open); m + durationMinutes <= toMinutes(hours.close); m += SLOT_STEP_MINUTES) {
    const time = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    const start = parseSlot(`${date}T${time}`);
    if (start.getTime() >= earliest && start > now && hasRoom(busy, start, durationMinutes, s.capacity)) times.push(time);
  }
  return times;
}

export type DayAvailability = { date: string; times: string[] };

/** Every day with at least one free time, today up to the shop's limit. */
export function availability(s: BookingSettings, durationMinutes: number, busy: Interval[], now: Date): DayAvailability[] {
  return Array.from({ length: s.horizonDays + 1 }, (_, i) => dateKey(new Date(now.getTime() + i * DAY_MS)))
    .map((date) => ({ date, times: timesForDay(s, date, durationMinutes, busy, now) }))
    .filter((d) => d.times.length > 0);
}

/** Server-side check of a time the browser sent: it must be one we'd offer right now. */
export function isBookable(s: BookingSettings, slot: string, durationMinutes: number, busy: Interval[], now: Date) {
  const [date, time] = slot.split("T");
  const lastDay = dateKey(new Date(now.getTime() + s.horizonDays * DAY_MS));
  return date >= dateKey(now) && date <= lastDay && timesForDay(s, date, durationMinutes, busy, now).includes(time);
}

/** Where the appointment happens, in words. */
export function whereText(location: string, shopLocation: string | null | undefined, address: string | null | undefined) {
  if (location === "online") return "Online - the shop will send you the details";
  if (location === "customer") return address ?? "At your place";
  return shopLocation ?? "At the shop";
}

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  availability,
  DEFAULT_BOOKING,
  durationLabel,
  formatWhen,
  hasRoom,
  isBookable,
  isRealSlot,
  parseSlot,
  peakOverlap,
  timesForDay,
  whereText,
  type BookingSettings,
  type Interval,
} from "./booking";
import { customerReceivedSms, customerStatusSms, merchantNewOrderEmail, merchantNewOrderSms, type MessageOrder } from "./messages";
import { actionLabel, allowedTransitions, progressSteps, statusLabel } from "./order-status";
import { bookingSettingsSchema, productSchema } from "./validation";

// Friday 18 Dec 2026, 08:00 in Ghana.
const now = new Date("2026-12-18T08:00:00Z");
const MONDAY = "2026-12-21";
const at = (slot: string, minutes: number): Interval => {
  const start = parseSlot(slot);
  return { start, end: new Date(start.getTime() + minutes * 60_000) };
};
const settings = (over: Partial<BookingSettings> = {}): BookingSettings => ({ ...DEFAULT_BOOKING, ...over });

describe("booking times", () => {
  it("offers every half hour that fits before closing", () => {
    const times = timesForDay(settings(), MONDAY, 90, [], now);
    assert.equal(times[0], "09:00");
    assert.equal(times.at(-1), "15:30"); // ends exactly at 17:00
    assert.equal(times.length, 14);
  });

  it("is closed on Sundays, days off, and when the service doesn't fit", () => {
    assert.deepEqual(timesForDay(settings(), "2026-12-20", 60, [], now), []);
    assert.deepEqual(timesForDay(settings({ daysOff: [MONDAY] }), MONDAY, 60, [], now), []);
    const short = settings({ hours: DEFAULT_BOOKING.hours.map(() => ({ open: "09:00", close: "10:00" })) });
    assert.deepEqual(timesForDay(short, MONDAY, 90, [], now), []);
  });

  it("respects the notice the shop needs", () => {
    assert.equal(timesForDay(settings({ noticeHours: 2 }), "2026-12-18", 60, [], now)[0], "10:00");
    assert.equal(timesForDay(settings({ noticeHours: 0 }), "2026-12-18", 60, [], new Date("2026-12-18T10:00:00Z"))[0], "10:30");
  });

  it("removes times that overlap a booking, but not back-to-back ones", () => {
    const times = timesForDay(settings(), MONDAY, 60, [at(`${MONDAY}T11:00`, 60)], now);
    for (const t of ["10:30", "11:00", "11:30"]) assert.ok(!times.includes(t), t);
    for (const t of ["10:00", "12:00"]) assert.ok(times.includes(t), t);
  });

  it("allows as many at once as the shop's capacity", () => {
    const one = [at(`${MONDAY}T11:00`, 60)];
    assert.ok(hasRoom(one, parseSlot(`${MONDAY}T11:00`), 60, 2));
    assert.ok(!hasRoom([...one, ...one], parseSlot(`${MONDAY}T11:30`), 60, 2));
  });

  it("counts bookings running together, not all that touch the slot", () => {
    // Two one-hour bookings back to back: never more than one at a time.
    const busy = [at(`${MONDAY}T10:00`, 60), at(`${MONDAY}T11:00`, 60)];
    assert.equal(peakOverlap(busy, parseSlot(`${MONDAY}T10:00`), parseSlot(`${MONDAY}T12:00`)), 1);
  });

  it("stops at the shop's limit and skips days with nothing free", () => {
    const days = availability(settings({ horizonDays: 3 }), 60, [], now).map((d) => d.date);
    assert.deepEqual(days, ["2026-12-18", "2026-12-19", MONDAY]);
  });

  it("only accepts times it would offer", () => {
    const s = settings({ horizonDays: 7 });
    assert.ok(isBookable(s, `${MONDAY}T10:00`, 60, [], now));
    for (const bad of [`${MONDAY}T10:10`, `${MONDAY}T20:00`, "2026-12-17T10:00", "2027-01-04T10:00", "2026-12-20T10:00"]) {
      assert.ok(!isBookable(s, bad, 60, [], now), bad);
    }
  });

  it("rejects dates that don't exist", () => {
    assert.ok(isRealSlot("2028-02-29T10:00"));
    assert.ok(!isRealSlot("2026-02-30T10:00"));
    assert.ok(!isRealSlot("2026-13-01T10:00"));
  });

  it("puts durations, times and places in words", () => {
    assert.deepEqual([45, 60, 90].map(durationLabel), ["45 min", "1 hr", "1 hr 30 min"]);
    assert.equal(formatWhen(parseSlot("2026-12-19T10:00")), "Sat 19 Dec, 10:00");
    assert.equal(whereText("customer", "Osu", "Volta Hall"), "Volta Hall");
    assert.equal(whereText("shop", "Osu", null), "Osu");
  });
});

describe("booking workflow", () => {
  it("goes New → Confirmed → Completed, with no Ready step", () => {
    assert.deepEqual(allowedTransitions("pending", "on_fulfillment", "booking"), ["processing", "cancelled"]);
    assert.deepEqual(allowedTransitions("processing", "paid", "booking"), ["completed", "cancelled"]);
    assert.deepEqual(allowedTransitions("pending", "awaiting", "booking"), []);
    assert.equal(statusLabel("processing", "booking"), "Confirmed");
    assert.equal(actionLabel("processing", "booking"), "Accept booking");
    assert.deepEqual(progressSteps("processing", "booking").map((s) => s.done), [true, true, false]);
  });
});

describe("booking settings form", () => {
  const form = { capacity: "2", noticeHours: "4", horizonDays: "14", daysOff: "", day1: "on", open1: "08:00", close1: "12:00" };

  it("reads opening hours; unticked days are closed", () => {
    const s = bookingSettingsSchema.parse(form);
    assert.deepEqual(s.hours[1], { open: "08:00", close: "12:00" });
    assert.equal(s.hours[2], null);
    assert.equal(s.capacity, 2);
  });

  it("refuses closing before opening, and out-of-range numbers", () => {
    assert.equal(bookingSettingsSchema.safeParse({ ...form, close1: "07:00" }).success, false);
    for (const capacity of ["0", "51", "", "1.5", "abc"]) {
      assert.equal(bookingSettingsSchema.safeParse({ ...form, capacity }).success, false, capacity);
    }
  });

  it("drops past, broken and repeated days off", () => {
    const s = bookingSettingsSchema.parse({ ...form, daysOff: "2999-12-25,2000-01-01,junk,2999-12-25,2999-01-01" });
    assert.deepEqual(s.daysOff, ["2999-01-01", "2999-12-25"]);
  });
});

describe("service products", () => {
  const base = { name: "Braiding", description: "", type: "service", price: "80", compareAtPrice: "", stock: "", categoryId: "" };
  it("need a duration, and never track stock", () => {
    assert.equal(productSchema.safeParse(base).success, false);
    const p = productSchema.parse({ ...base, durationMinutes: "90", serviceLocation: "customer", trackStock: "on", stock: "3" });
    assert.deepEqual([p.durationMinutes, p.serviceLocation, p.stock], [90, "customer", null]);
  });
  it("goods ignore booking fields", () => {
    const p = productSchema.parse({ ...base, type: "good", durationMinutes: "90", serviceLocation: "online" });
    assert.deepEqual([p.durationMinutes, p.serviceLocation], [null, null]);
  });
});

describe("booking messages", () => {
  const order: MessageOrder = {
    number: 1007,
    totalMinor: 20000,
    customerName: "Esi Mensah",
    customerPhone: "0241234567",
    deliveryMethod: "booking",
    deliveryAddress: null,
    notes: null,
    paid: false,
    items: [{ name: "Graduation Styling", quantity: 1, unitPriceMinor: 20000 }],
    booking: { when: "Sat 19 Dec, 10:00", where: "Osu, Accra" },
  };

  it("tell the merchant what, when, how it's paid and who", () => {
    assert.equal(
      merchantNewOrderSms(order),
      "New booking #1007: Graduation Styling, Sat 19 Dec, 10:00. GHS 200.00 pay at the appointment. Esi Mensah, 0241234567. Open CediShop to accept it.",
    );
    const mail = merchantNewOrderEmail("Ama Styles", order, "https://x");
    assert.match(mail.subject, /^New booking #1007/);
    assert.match(mail.text, /When: Sat 19 Dec, 10:00\. Where: Osu, Accra/);
    assert.doesNotMatch(mail.text, /Pickup/);
  });

  it("tell the customer it's requested, confirmed or cancelled", () => {
    assert.match(customerReceivedSms("Ama Styles", order, "https://x"), /booking request #1007 for Sat 19 Dec, 10:00/);
    assert.equal(customerStatusSms("Ama Styles", order, "processing"), "Ama Styles: your booking #1007 for Sat 19 Dec, 10:00 is confirmed. Where: Osu, Accra");
    assert.match(customerStatusSms("Ama Styles", order, "cancelled")!, /sorry, your booking #1007 for Sat 19 Dec, 10:00 was cancelled/);
    assert.equal(customerStatusSms("Ama Styles", order, "completed"), null);
  });
});

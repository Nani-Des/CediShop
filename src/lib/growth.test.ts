import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { niceMax, percentChange, salesPeriod } from "./analytics";
import { CODE_PATTERN, discountFor, normalizeCode } from "./discounts";
import { deliveryFeeFor } from "./fulfillment";
import { discountSchema, fulfillmentSchema } from "./validation";

describe("discountFor", () => {
  it("takes a percentage, rounding in the shop's favour", () => {
    assert.equal(discountFor({ kind: "percent", value: 10, minSubtotalMinor: 0 }, 999), 99);
    assert.equal(discountFor({ kind: "percent", value: 100, minSubtotalMinor: 0 }, 999), 999);
  });
  it("never takes off more than the items cost", () => {
    assert.equal(discountFor({ kind: "amount", value: 2000, minSubtotalMinor: 0 }, 1500), 1500);
  });
  it("needs the minimum spend", () => {
    const rule = { kind: "amount", value: 500, minSubtotalMinor: 5000 } as const;
    assert.equal(discountFor(rule, 4999), 0);
    assert.equal(discountFor(rule, 5000), 500);
  });
});

it("normalizeCode accepts how people type codes", () => {
  assert.equal(normalizeCode(" summer 10 "), "SUMMER10");
  assert.ok(CODE_PATTERN.test("SUMMER10") && !CODE_PATTERN.test("AB") && !CODE_PATTERN.test("50%OFF"));
});

describe("discountSchema", () => {
  const base = { code: "summer10", kind: "percent", percent: "10", amount: "", minSpend: "", maxUses: "", endsOn: "", oncePerCustomer: "on" };
  const now = "2026-12-19";
  const parse = (over: object) => discountSchema(now).safeParse({ ...base, ...over });
  it("builds what is stored", () => {
    assert.deepEqual(parse({}).data, { code: "SUMMER10", kind: "percent", value: 10, minSubtotalMinor: 0, maxUses: null, endsAt: null, oncePerCustomer: true });
    const r = parse({ kind: "amount", percent: "", amount: "5", minSpend: "50", maxUses: "20", endsOn: "2026-12-31", oncePerCustomer: undefined }).data!;
    assert.deepEqual([r.value, r.minSubtotalMinor, r.maxUses, r.endsAt?.toISOString(), r.oncePerCustomer], [500, 5000, 20, "2026-12-31T23:59:59.000Z", false]);
  });
  it("refuses nonsense", () => {
    for (const over of [{ code: "a" }, { percent: "0" }, { percent: "101" }, { percent: "1.5" }, { kind: "amount", amount: "" }, { maxUses: "0" }, { endsOn: "2026-12-18" }]) {
      assert.equal(parse(over).success, false, JSON.stringify(over));
    }
  });
});

describe("delivery areas", () => {
  const form = (zones: unknown) => fulfillmentSchema.safeParse({ deliveryEnabled: "on", deliveryPricing: "areas", zones: JSON.stringify(zones) });
  it("stores areas with their prices", () => {
    const f = form([{ name: " Legon campus ", fee: "5" }, { name: "Madina", fee: "" }]).data!;
    assert.deepEqual(f.delivery.zones, [{ name: "Legon campus", feeMinor: 500 }, { name: "Madina", feeMinor: 0 }]);
    assert.equal(deliveryFeeFor(f, "Legon campus"), 500);
    assert.equal(deliveryFeeFor(f, "Madina"), 0);
    assert.equal(deliveryFeeFor(f, "Kumasi"), null);
    assert.equal(deliveryFeeFor(f, null), null);
  });
  it("refuses no areas, doubles, blanks and bad prices", () => {
    for (const z of [[], [{ name: "Legon", fee: "1" }, { name: "legon ", fee: "2" }], [{ name: "", fee: "1" }], [{ name: "Legon", fee: "x" }]]) {
      assert.equal(form(z).success, false, JSON.stringify(z));
    }
  });
  it("one price ignores areas", () => {
    const f = fulfillmentSchema.parse({ deliveryEnabled: "on", deliveryPricing: "flat", deliveryFee: "7", zones: "[]" });
    assert.equal(f.delivery.zones, undefined);
    assert.equal(deliveryFeeFor(f, null), 700);
  });
});

describe("salesPeriod", () => {
  const now = new Date("2027-03-17T15:30:00Z"); // a Wednesday
  it("7 days end today and compare with the same time a week before", () => {
    const p = salesPeriod("7d", now);
    assert.deepEqual([p.buckets.length, p.buckets[0].key, p.buckets.at(-1)!.key], [7, "2027-03-11", "2027-03-17"]);
    assert.deepEqual([p.previous.from.toISOString(), p.previous.to.toISOString()], ["2027-03-04T00:00:00.000Z", "2027-03-10T15:30:00.000Z"]);
  });
  it("weeks start on Monday and months on the 1st", () => {
    assert.equal(salesPeriod("13w", now).buckets.at(-1)!.key, "2027-03-15");
    const y = salesPeriod("12m", now);
    assert.deepEqual([y.buckets[0].key, y.buckets.at(-1)!.key], ["2026-04-01", "2027-03-01"]);
  });
  it("the two periods never overlap, even from 29 February", () => {
    const p = salesPeriod("12m", new Date("2028-02-29T12:00:00Z"));
    assert.ok(p.previous.to <= p.from);
  });
});

it("percentChange and niceMax", () => {
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(5, 0), null);
  assert.deepEqual([0, 7, 12, 23, 480, 1000].map(niceMax), [1, 10, 20, 25, 500, 1000]);
});

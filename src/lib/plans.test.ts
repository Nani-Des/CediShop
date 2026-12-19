import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orderIdFromReference, paymentReference } from "./payments";
import { addMonths, currentPlan, isPlanReference, paidPeriod, planReference, planStage } from "./plans";

const d = (s: string) => new Date(`${s}T12:00:00Z`);
const now = d("2027-03-15");
const iso = (x: Date) => x.toISOString().slice(0, 10);

describe("currentPlan and planStage", () => {
  const cases: [Date | null, "free" | "pro", string][] = [
    [null, "pro", "active"],
    [d("2027-04-30"), "pro", "active"],
    [d("2027-03-20"), "pro", "ending"],
    [d("2027-03-10"), "pro", "grace"],
    [d("2027-03-08"), "free", "lapsed"],
  ];
  for (const [ends, plan, stage] of cases) {
    it(`Pro ending ${ends ? iso(ends) : "never"} is ${stage}`, () => {
      assert.equal(currentPlan("pro", ends, now), plan);
      assert.equal(planStage("pro", ends, now), stage);
    });
  }
  it("free stays free whatever the date says", () => {
    assert.equal(currentPlan("free", d("2030-01-01"), now), "free");
    assert.equal(planStage("free", null, now), "free");
  });
});

describe("paidPeriod", () => {
  const end = (plan: "free" | "pro", ends: Date | null, p: "month" | "year") => iso(paidPeriod(plan, ends, p, now).end);
  it("starts today for a free or lapsed shop", () => {
    assert.equal(end("free", null, "month"), "2027-04-15");
    assert.equal(end("pro", d("2027-01-01"), "year"), "2028-03-15");
  });
  it("adds to the time left, and to the old end within the grace week", () => {
    assert.equal(end("pro", d("2027-05-01"), "month"), "2027-06-01");
    assert.equal(end("pro", d("2027-03-10"), "month"), "2027-04-10");
  });
});

it("addMonths keeps to the end of short months", () => {
  assert.equal(iso(addMonths(d("2027-01-31"), 1)), "2027-02-28");
  assert.equal(iso(addMonths(d("2028-02-29"), 12)), "2029-02-28");
  assert.equal(iso(addMonths(d("2027-12-15"), 1)), "2028-01-15");
});

it("plan and order references can't be confused", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.ok(isPlanReference(planReference(id)));
  assert.equal(orderIdFromReference(planReference(id)), null);
  assert.ok(!isPlanReference(paymentReference(id, "deadbeef")));
});

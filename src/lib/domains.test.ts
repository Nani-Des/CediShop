import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { healthAfterCheck, OFFLINE_AFTER_MS, parseDomain, relativeName } from "./domains";

const p = (s: string) => parseDomain(s, "cedishop.com");

describe("parseDomain", () => {
  it("accepts what people paste", () => {
    for (const s of ["kofibakes.com", " https://www.KofiBakes.com/shop?x=1 ", "kofibakes.com."]) {
      assert.deepEqual(p(s), { domain: "kofibakes.com", apex: "kofibakes.com", isApex: true });
    }
  });
  it("knows two-part endings such as .com.gh", () => {
    assert.deepEqual(p("kofibakes.com.gh"), { domain: "kofibakes.com.gh", apex: "kofibakes.com.gh", isApex: true });
    assert.deepEqual(p("shop.kofibakes.com.gh"), { domain: "shop.kofibakes.com.gh", apex: "kofibakes.com.gh", isApex: false });
  });
  it("refuses what can't be a merchant's domain", () => {
    for (const s of ["", "kofibakes", "com.gh", "192.168.1.1", "localhost", "me@kofi.com", "kofi bakes.com", "kofi.notarealtld", "http://"]) {
      assert.ok("error" in p(s), s);
    }
  });
  it("refuses CediShop's and other providers' addresses", () => {
    for (const s of ["cedishop.com", "app.cedishop.com", "kofi.vercel.app", "kofi.github.io"]) assert.ok("error" in p(s), s);
    assert.ok(!("error" in p("notcedishop.com")));
  });
});

it("relativeName gives the name registrars ask for", () => {
  assert.equal(relativeName("kofi.com", "kofi.com"), "@");
  assert.equal(relativeName("_cedishop.shop.kofi.com", "kofi.com"), "_cedishop.shop");
});

describe("healthAfterCheck", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  it("doesn't act on the first failure, recovers, and gives up after a while", () => {
    assert.deepEqual(healthAfterCheck(false, null, now), { offline: false, failingSince: now });
    assert.deepEqual(healthAfterCheck(true, now, now), { offline: false, failingSince: null });
    assert.equal(healthAfterCheck(false, new Date(now.getTime() - OFFLINE_AFTER_MS), now).offline, true);
  });
});

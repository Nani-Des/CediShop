import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isValidSlug, resolveHost } from "./platform";

describe("resolveHost (production root domain)", () => {
  const r = (host: string | null) => resolveHost(host, "cedishop.com");

  it("serves the marketing site on the root and www", () => {
    assert.deepEqual(r("cedishop.com"), { kind: "platform" });
    assert.deepEqual(r("www.cedishop.com"), { kind: "platform" });
    assert.deepEqual(r(null), { kind: "platform" });
  });

  it("routes platform subdomains", () => {
    assert.deepEqual(r("app.cedishop.com"), { kind: "app" });
    assert.deepEqual(r("admin.cedishop.com"), { kind: "admin" });
    assert.deepEqual(r("api.cedishop.com"), { kind: "platform" });
  });

  it("routes shop subdomains by slug, case-insensitively", () => {
    assert.deepEqual(r("kofibakes.cedishop.com"), { kind: "store", site: "kofibakes" });
    assert.deepEqual(r("KofiBakes.CediShop.com"), { kind: "store", site: "kofibakes" });
  });

  it("treats nested subdomains as platform, not as a shop", () => {
    assert.deepEqual(r("a.b.cedishop.com"), { kind: "platform" });
  });

  it("routes custom domains and strips ports", () => {
    assert.deepEqual(r("kofibakes.com"), { kind: "store", site: "kofibakes.com" });
    assert.deepEqual(r("www.kofibakes.com"), { kind: "store", site: "kofibakes.com" });
    assert.deepEqual(r("shop.ama.com.gh:443"), { kind: "store", site: "shop.ama.com.gh" });
  });

  it("does not let a look-alike domain impersonate the platform", () => {
    assert.deepEqual(r("evilcedishop.com"), { kind: "store", site: "evilcedishop.com" });
  });

  it("serves the platform on Vercel preview URLs", () => {
    assert.deepEqual(r("cedishop-git-main.vercel.app"), { kind: "platform" });
  });
});

describe("resolveHost (local development)", () => {
  const r = (host: string) => resolveHost(host, "localhost:3000");

  it("works with *.localhost subdomains", () => {
    assert.deepEqual(r("localhost:3000"), { kind: "platform" });
    assert.deepEqual(r("kofibakes.localhost:3000"), { kind: "store", site: "kofibakes" });
    assert.deepEqual(r("app.localhost:3000"), { kind: "app" });
  });
});

describe("isValidSlug", () => {
  it("accepts simple lowercase slugs", () => {
    assert.ok(isValidSlug("kofibakes"));
    assert.ok(isValidSlug("ama-styles-2"));
  });
  it("rejects reserved, dotted, uppercase or malformed slugs", () => {
    for (const bad of ["app", "admin", "www", "kofi.bakes", "Kofi", "-kofi", "kofi-", "k", "a b"]) {
      assert.equal(isValidSlug(bad), false, bad);
    }
  });
});

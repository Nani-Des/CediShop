import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { newShopSchema, normalizeGhanaPhone, signupSchema, slugify } from "./validation";
import { readableOn } from "./theme";

describe("normalizeGhanaPhone", () => {
  it("accepts common Ghana formats", () => {
    for (const input of ["0241234567", "024 123 4567", "+233241234567", "233 24 123 4567", "020-123-4567", "0551234567"]) {
      assert.ok(normalizeGhanaPhone(input), input);
    }
    assert.equal(normalizeGhanaPhone("+233 24 123 4567"), "0241234567");
  });
  it("rejects non-mobile or malformed numbers", () => {
    for (const input of ["024123456", "02412345678", "0441234567", "hello", ""]) {
      assert.equal(normalizeGhanaPhone(input), null, input);
    }
  });
});

describe("signupSchema", () => {
  it("normalises email and phone", () => {
    const r = signupSchema.parse({ name: "Ama", email: " Ama@Example.COM ", phone: "+233 55 987 6543", password: "longenough" });
    assert.equal(r.email, "ama@example.com");
    assert.equal(r.phone, "0559876543");
  });
  it("rejects short passwords", () => {
    assert.equal(signupSchema.safeParse({ name: "Ama", email: "a@b.co", phone: "0241234567", password: "short" }).success, false);
  });
});

describe("newShopSchema", () => {
  const base = {
    name: "Kofi Bakes", slug: "kofibakes", tagline: "", description: "", category: "food",
    contactPhone: "0241234567", whatsapp: "024 123 4567", location: "",
    palette: "warm", primaryColor: "#b45309", font: "rounded",
  };
  it("accepts a valid shop and converts WhatsApp to wa.me format", () => {
    const r = newShopSchema.parse(base);
    assert.equal(r.whatsapp, "233241234567");
    assert.equal(r.tagline, null);
  });
  it("rejects reserved or malformed slugs", () => {
    for (const slug of ["app", "admin", "kofi.bakes", "k"]) {
      assert.equal(newShopSchema.safeParse({ ...base, slug }).success, false, slug);
    }
  });
  it("rejects unknown palettes and bad colours", () => {
    assert.equal(newShopSchema.safeParse({ ...base, palette: "neon" }).success, false);
    assert.equal(newShopSchema.safeParse({ ...base, primaryColor: "red" }).success, false);
  });
});

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    assert.equal(slugify("Ama's Styles & Co."), "ama-s-styles-co");
    assert.equal(slugify("  Kofi  Bakes!! "), "kofi-bakes");
  });
});

describe("readableOn", () => {
  it("picks white text on dark colours and dark text on light ones", () => {
    assert.equal(readableOn("#111111"), "#ffffff");
    assert.equal(readableOn("#0f766e"), "#ffffff");
    assert.equal(readableOn("#facc15"), "#111111");
    assert.equal(readableOn("#ffffff"), "#111111");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signParams } from "./cloudinary";
import { imageUrl, isTenantImageUrl } from "./images";
import { parseCedis, toCedisInput } from "./money";
import { itemSlug, productSchema } from "./validation";

describe("parseCedis", () => {
  it("turns what merchants type into pesewas", () => {
    const cases: [string, number][] = [
      ["25", 2500],
      ["12.5", 1250],
      ["12.50", 1250],
      ["0.10", 10],
      ["1,200", 120000],
      ["GH₵ 25", 2500],
      ["ghs 7.99", 799],
      [" 3 ", 300],
    ];
    for (const [input, minor] of cases) assert.equal(parseCedis(input), minor, input);
  });
  it("rejects anything ambiguous", () => {
    for (const input of ["", "-5", "12.345", "abc", "1.2.3", "12,50.5x"]) assert.equal(parseCedis(input), null, input);
  });
  it("round-trips through the edit form", () => {
    assert.equal(toCedisInput(2500), "25");
    assert.equal(toCedisInput(1250), "12.50");
    assert.equal(toCedisInput(null), "");
    assert.equal(parseCedis(toCedisInput(1999)), 1999);
  });
});

describe("productSchema", () => {
  const base = { name: "Jollof", description: "", type: "good", price: "25", compareAtPrice: "", stock: "", categoryId: "" };

  it("parses a minimal product", () => {
    const r = productSchema.parse(base);
    assert.equal(r.priceMinor, 2500);
    assert.equal(r.compareAtPriceMinor, null);
    assert.equal(r.stock, null);
    assert.equal(r.categoryId, null);
    assert.equal(r.isActive, false); // unchecked checkbox
  });
  it("tracks stock only when asked", () => {
    assert.equal(productSchema.parse({ ...base, trackStock: "on", stock: "12" }).stock, 12);
    assert.equal(productSchema.safeParse({ ...base, trackStock: "on", stock: "" }).success, false);
    assert.equal(productSchema.safeParse({ ...base, trackStock: "on", stock: "-1" }).success, false);
  });
  it("requires the original price to be higher than the price", () => {
    assert.equal(productSchema.safeParse({ ...base, compareAtPrice: "20" }).success, false);
    assert.equal(productSchema.parse({ ...base, compareAtPrice: "30" }).compareAtPriceMinor, 3000);
  });
  it("rejects missing or silly prices", () => {
    for (const price of ["", "0", "0.05", "abc"]) assert.equal(productSchema.safeParse({ ...base, price }).success, false, price);
  });
  it("rejects a non-uuid category", () => {
    assert.equal(productSchema.safeParse({ ...base, categoryId: "1 OR 1=1" }).success, false);
  });
});

describe("itemSlug", () => {
  it("makes readable URLs", () => {
    assert.equal(itemSlug("Jollof Rice & Chicken!"), "jollof-rice-chicken");
    assert.equal(itemSlug("Crème brûlée"), "creme-brulee");
    assert.equal(itemSlug("🎂🎂"), "item");
  });
});

describe("Cloudinary images", () => {
  const T = "11111111-1111-4111-8111-111111111111";
  const url = `https://res.cloudinary.com/demo/image/upload/v1712/cedishop/${T}/products/abc.jpg`;

  it("adds resize/compress instructions to Cloudinary URLs only", () => {
    assert.equal(
      imageUrl(url, 600),
      `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_fill,g_auto,ar_1:1,w_600/v1712/cedishop/${T}/products/abc.jpg`,
    );
    assert.equal(imageUrl("https://example.com/a.jpg", 600), "https://example.com/a.jpg");
  });

  it("accepts only this shop's own uploads", () => {
    assert.ok(isTenantImageUrl(url, "demo", T, "products"));
    assert.ok(!isTenantImageUrl(url, "demo", T, "branding"), "wrong folder");
    assert.ok(!isTenantImageUrl(url, "other-cloud", T, "products"), "wrong account");
    assert.ok(!isTenantImageUrl(url.replace(T, "22222222-2222-4222-8222-222222222222"), "demo", T, "products"), "other shop");
    assert.ok(!isTenantImageUrl(`https://evil.com/?${url}`, "demo", T, "products"), "other site");
    assert.ok(!isTenantImageUrl(url.replace("abc.jpg", "../../x.jpg"), "demo", T, "products"), "path tricks");
  });

  it("signs upload parameters the way Cloudinary documents", () => {
    // Example from Cloudinary's "Generating authentication signatures" docs.
    const sig = signParams(
      { eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: "1315060510" },
      "abcd",
    );
    assert.equal(sig, "bfd09f95f331f558cbd1320e67aa8d488770583e");
  });
});

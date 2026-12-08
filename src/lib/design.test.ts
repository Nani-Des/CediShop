import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeLike } from "../db/like";
import { shopBaseUrl } from "./platform";
import { completeSections, SECTION_TYPES } from "./theme";
import { designSchema } from "./validation";

describe("completeSections", () => {
  it("keeps the shop's order and adds new section types as hidden", () => {
    const result = completeSections([{ type: "about" }, { type: "hero", heading: "Hi" }]);
    assert.deepEqual(result.slice(0, 2), [{ type: "about" }, { type: "hero", heading: "Hi" }]);
    assert.equal(result.length, SECTION_TYPES.length);
    assert.ok(result.slice(2).every((s) => s.hidden));
  });
  it("falls back to the defaults for shops with no sections", () => {
    assert.ok(completeSections([]).some((s) => s.type === "hero" && !s.hidden));
  });
  it("drops unknown section types", () => {
    // @ts-expect-error — simulating stale data in the database
    assert.ok(!completeSections([{ type: "carousel" }]).some((s) => s.type === ("carousel" as string)));
  });
});

describe("designSchema", () => {
  const sections = (list: unknown) => ({ template: "bold", sections: JSON.stringify(list) });

  it("accepts a valid design and trims empty text away", () => {
    const r = designSchema.parse(sections([{ type: "hero", heading: "  Welcome ", ctaLabel: "" }, { type: "about", hidden: true }]));
    assert.equal(r.template, "bold");
    // As stored (JSON drops undefined values).
    assert.deepEqual(JSON.parse(JSON.stringify(r.sections[0])), { type: "hero", heading: "Welcome" });
    assert.equal(r.sections[1].hidden, true);
  });
  it("rejects unknown templates, section types, duplicates and junk", () => {
    assert.equal(designSchema.safeParse({ template: "neon", sections: "[]" }).success, false);
    assert.equal(designSchema.safeParse(sections([{ type: "script" }])).success, false);
    assert.equal(designSchema.safeParse(sections([{ type: "hero" }, { type: "hero" }])).success, false);
    assert.equal(designSchema.safeParse({ template: "bold", sections: "{not json" }).success, false);
    assert.equal(designSchema.safeParse(sections([{ type: "hero", heading: "x".repeat(81) }])).success, false);
  });
  it("strips unexpected fields", () => {
    const r = designSchema.parse(sections([{ type: "about", onclick: "alert(1)" }]));
    assert.deepEqual(JSON.parse(JSON.stringify(r.sections[0])), { type: "about" });
  });
});

describe("escapeLike", () => {
  it("makes wildcards literal", () => {
    assert.equal(escapeLike("50% off_now\\"), "50\\% off\\_now\\\\");
  });
});

describe("shopBaseUrl", () => {
  it("prefers the shop's own domain", () => {
    assert.equal(shopBaseUrl({ slug: "kofibakes", customDomain: "kofibakes.com" }), "https://kofibakes.com");
    assert.match(shopBaseUrl({ slug: "kofibakes", customDomain: null }), /^https?:\/\/kofibakes\./);
  });
});

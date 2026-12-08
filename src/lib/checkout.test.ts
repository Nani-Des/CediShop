import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { availableMethods } from "./fulfillment";
import { checkoutSchema, fulfillmentSchema } from "./validation";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";

describe("checkoutSchema", () => {
  const base = {
    name: "Esi Mensah",
    phone: "024 123 4567",
    email: "",
    method: "pickup",
    address: "",
    notes: "",
    items: JSON.stringify([{ productId: P1, quantity: 2 }]),
    expectedSubtotal: "2000",
    website: "",
  };

  it("parses a pickup order", () => {
    const r = checkoutSchema.parse(base);
    assert.equal(r.phone, "0241234567");
    assert.equal(r.email, null);
    assert.equal(r.address, null);
    assert.deepEqual(r.items, [{ productId: P1, quantity: 2 }]);
    assert.equal(r.expectedSubtotal, 2000);
  });
  it("accepts a pickup form, which has no address field at all", () => {
    const { address, ...pickupForm } = base;
    void address;
    const r = checkoutSchema.parse(pickupForm);
    assert.equal(r.address, null);
    assert.equal(r.method, "pickup");
  });
  it("requires an address for delivery", () => {
    assert.equal(checkoutSchema.safeParse({ ...base, method: "delivery" }).success, false);
    assert.equal(checkoutSchema.safeParse({ ...base, method: "delivery", address: "Commonwealth Hall, room 214" }).success, true);
  });
  it("rejects bad carts", () => {
    const bad = [
      "[]",
      "not json",
      JSON.stringify([{ productId: "x", quantity: 1 }]),
      JSON.stringify([{ productId: P1, quantity: 0 }]),
      JSON.stringify([{ productId: P1, quantity: 100 }]),
      JSON.stringify([{ productId: P1, quantity: 1.5 }]),
      JSON.stringify([{ productId: P1, quantity: 1 }, { productId: P1, quantity: 1 }]),
    ];
    for (const items of bad) assert.equal(checkoutSchema.safeParse({ ...base, items }).success, false, items);
    assert.equal(checkoutSchema.safeParse({ ...base, items: JSON.stringify([{ productId: P1, quantity: 1 }, { productId: P2, quantity: 3 }]) }).success, true);
  });
  it("rejects spam bots that fill the honeypot", () => {
    assert.equal(checkoutSchema.safeParse({ ...base, website: "http://spam.example" }).success, false);
  });
  it("rejects invalid phone, email and method", () => {
    assert.equal(checkoutSchema.safeParse({ ...base, phone: "12345" }).success, false);
    assert.equal(checkoutSchema.safeParse({ ...base, email: "nope" }).success, false);
    assert.equal(checkoutSchema.safeParse({ ...base, method: "drone" }).success, false);
  });
});

describe("fulfillmentSchema", () => {
  it("builds the stored settings", () => {
    const r = fulfillmentSchema.parse({ pickupEnabled: "on", pickupInstructions: " Room 12 ", deliveryEnabled: "on", deliveryFee: "5", deliveryNote: "" });
    assert.deepEqual(r, { pickup: { enabled: true, instructions: "Room 12" }, delivery: { enabled: true, feeMinor: 500 } });
  });
  it("treats an empty fee as free delivery", () => {
    const r = fulfillmentSchema.parse({ deliveryEnabled: "on", deliveryFee: "", pickupInstructions: "", deliveryNote: "" });
    assert.equal(r.delivery.feeMinor, 0);
    assert.equal(r.pickup.enabled, false);
  });
  it("accepts a form where the hidden option's fields weren't sent", () => {
    // Unticking "We deliver" removes the fee and note inputs from the page.
    const r = fulfillmentSchema.parse({ pickupEnabled: "on", pickupInstructions: "Room 12" });
    assert.deepEqual(r, { pickup: { enabled: true, instructions: "Room 12" }, delivery: { enabled: false, feeMinor: 0 } });
  });
  it("requires at least one option", () => {
    const r = fulfillmentSchema.safeParse({});
    assert.equal(r.success, false);
    assert.equal(r.error?.issues[0].path[0], "pickupEnabled");
    assert.equal(fulfillmentSchema.safeParse({ pickupInstructions: "", deliveryFee: "", deliveryNote: "" }).success, false);
  });
});

describe("availableMethods", () => {
  it("lists what the shop offers, never nothing", () => {
    assert.deepEqual(availableMethods({ pickup: { enabled: true }, delivery: { enabled: true, feeMinor: 0 } }), ["pickup", "delivery"]);
    assert.deepEqual(availableMethods({ pickup: { enabled: false }, delivery: { enabled: true, feeMinor: 0 } }), ["delivery"]);
    assert.deepEqual(availableMethods({ pickup: { enabled: false }, delivery: { enabled: false, feeMinor: 0 } }), ["pickup"]);
    assert.deepEqual(availableMethods(null), ["pickup"]);
  });
});

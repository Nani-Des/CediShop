import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import {
  availablePayments,
  estimatedPayout,
  orderIdFromReference,
  paymentEmail,
  paymentExpired,
  paymentReference,
  platformFee,
} from "./payments";
import { verifyWebhookSignature } from "./paystack";
import { checkoutSchema, paymentOptionsSchema, payoutSchema } from "./validation";

const ORDER = "0f8c2a4e-1b3d-4c5e-9f60-7a8b9c0d1e2f";

describe("commission", () => {
  it("is 5% on Free and 2% on Pro, rounded to the pesewa", () => {
    assert.equal(platformFee(10_000, "free"), 500);
    assert.equal(platformFee(10_000, "pro"), 200);
    assert.equal(platformFee(1_250, "free"), 63); // 62.5 → 63
    assert.equal(platformFee(0, "free"), 0);
  });

  it("estimates the shop's payout after commission and Paystack's fee", () => {
    // GH₵100 order, GH₵5 commission, ~1.95% Paystack fee (GH₵1.95)
    assert.equal(estimatedPayout(10_000, 500), 9_305);
  });
});

describe("availablePayments", () => {
  it("offers online only when the shop enabled it and can be paid", () => {
    assert.deepEqual(availablePayments({ online: true, onFulfillment: true }, true), ["online", "on_fulfillment"]);
    assert.deepEqual(availablePayments({ online: true, onFulfillment: true }, false), ["on_fulfillment"]);
    assert.deepEqual(availablePayments({ online: false, onFulfillment: true }, true), ["on_fulfillment"]);
  });

  it("supports online-only shops", () => {
    assert.deepEqual(availablePayments({ online: true, onFulfillment: false }, true), ["online"]);
  });

  it("never leaves checkout without a way to pay", () => {
    assert.deepEqual(availablePayments({ online: true, onFulfillment: false }, false), ["on_fulfillment"]);
    assert.deepEqual(availablePayments(null, true), ["on_fulfillment"]);
  });
});

describe("payment references", () => {
  it("round-trip to the order id", () => {
    const ref = paymentReference(ORDER, "a1b2c3d4");
    assert.equal(ref, "cs-0f8c2a4e1b3d4c5e9f607a8b9c0d1e2f-a1b2c3d4");
    assert.match(ref, /^[A-Za-z0-9.=-]+$/, "only characters Paystack allows");
    assert.equal(orderIdFromReference(ref), ORDER);
  });

  it("reject anything else", () => {
    assert.equal(orderIdFromReference("T123456789"), null);
    assert.equal(orderIdFromReference(`cs-${"0".repeat(32)}-zz`), null);
    assert.equal(orderIdFromReference(""), null);
  });
});

describe("paymentExpired", () => {
  const placed = new Date("2026-12-08T10:00:00Z");
  it("holds stock for 30 minutes", () => {
    assert.equal(paymentExpired(placed, new Date("2026-12-08T10:29:00Z")), false);
    assert.equal(paymentExpired(placed, new Date("2026-12-08T10:31:00Z")), true);
  });
});

describe("paymentEmail", () => {
  it("uses the customer's email, or a stand-in from their phone", () => {
    assert.equal(paymentEmail("esi@example.com", "0241234567"), "esi@example.com");
    assert.equal(paymentEmail(null, "0241234567"), "0241234567@customers.cedishop.online");
  });
});

describe("verifyWebhookSignature", () => {
  const secret = "sk_test_abc";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "x" } });
  const sign = (b: string, s = secret) => createHmac("sha512", s).update(b).digest("hex");

  it("accepts Paystack's HMAC-SHA512 signature", () => {
    assert.equal(verifyWebhookSignature(body, sign(body), secret), true);
  });

  it("rejects a tampered body, wrong key or missing signature", () => {
    assert.equal(verifyWebhookSignature(body.replace("x", "y"), sign(body), secret), false);
    assert.equal(verifyWebhookSignature(body, sign(body, "sk_test_other"), secret), false);
    assert.equal(verifyWebhookSignature(body, null, secret), false);
    assert.equal(verifyWebhookSignature(body, "short", secret), false);
    assert.equal(verifyWebhookSignature(body, sign(body), undefined), false);
  });
});

describe("payment forms", () => {
  it("payout: normalises a MoMo number to the local 10 digits", () => {
    const r = payoutSchema.safeParse({ type: "mobile_money", bankCode: "MTN", accountNumber: "+233 24 123 4567" });
    assert.ok(r.success);
    assert.equal(r.data.accountNumber, "0241234567");
  });

  it("payout: rejects a bad MoMo number and a non-numeric bank account", () => {
    assert.equal(payoutSchema.safeParse({ type: "mobile_money", bankCode: "MTN", accountNumber: "12345" }).success, false);
    assert.equal(payoutSchema.safeParse({ type: "bank", bankCode: "GCB", accountNumber: "12-34abc" }).success, false);
    const ok = payoutSchema.safeParse({ type: "bank", bankCode: "GCB", accountNumber: "1234 5678 901" });
    assert.ok(ok.success);
    assert.equal(ok.data.accountNumber, "12345678901");
  });

  it("payout: needs a provider", () => {
    assert.equal(payoutSchema.safeParse({ type: "bank", bankCode: "", accountNumber: "1234567890" }).success, false);
  });

  it("options: at least one way to pay", () => {
    assert.equal(paymentOptionsSchema.safeParse({}).success, false);
    assert.deepEqual(paymentOptionsSchema.parse({ online: "on" }), { online: true, onFulfillment: false });
  });

  it("checkout: payment defaults to pay-on-fulfillment and rejects unknown values", () => {
    const base = {
      name: "Esi Mensah",
      phone: "024 123 4567",
      method: "pickup",
      items: JSON.stringify([{ productId: ORDER, quantity: 1 }]),
      expectedSubtotal: "1000",
    };
    assert.equal(checkoutSchema.parse(base).payment, "on_fulfillment");
    assert.equal(checkoutSchema.parse({ ...base, payment: "online" }).payment, "online");
    assert.equal(checkoutSchema.safeParse({ ...base, payment: "bitcoin" }).success, false);
  });
});

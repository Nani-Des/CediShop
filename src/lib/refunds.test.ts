import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canPayOnlineInstead, checkRefundAmount, readRefundEvent } from "./payments";
import { customerRefundSms, merchantPaidOnlineSms } from "./messages";

const paid = { paymentStatus: "paid", status: "completed", totalMinor: 10_000, refundedMinor: 0 };

describe("checkRefundAmount", () => {
  it("allows part or all of a finished order", () => {
    assert.equal(checkRefundAmount(paid, 2_500), null);
    assert.equal(checkRefundAmount(paid, 10_000), null);
  });
  it("never goes past what's left", () => {
    assert.match(checkRefundAmount({ ...paid, refundedMinor: 8_000 }, 2_001)!, /up to 20\.00/);
    assert.equal(checkRefundAmount({ ...paid, refundedMinor: 8_000 }, 2_000), null);
    assert.match(checkRefundAmount({ ...paid, refundedMinor: 10_000 }, 1)!, /in full/);
  });
  it("refuses nonsense amounts", () => {
    for (const a of [0, -5, 1.5, NaN]) assert.ok(checkRefundAmount(paid, a));
  });
  it("only orders paid online, never cancelled ones", () => {
    assert.ok(checkRefundAmount({ ...paid, paymentStatus: "on_fulfillment" }, 100));
    assert.ok(checkRefundAmount({ ...paid, paymentStatus: "awaiting" }, 100));
    assert.ok(checkRefundAmount({ ...paid, status: "cancelled" }, 100));
  });
  it("an open order refunded in full is a cancellation (so stock goes back)", () => {
    assert.match(checkRefundAmount({ ...paid, status: "processing" }, 10_000)!, /cancel/);
    assert.equal(checkRefundAmount({ ...paid, status: "processing" }, 9_999), null);
  });
});

describe("readRefundEvent", () => {
  it("reads processed and failed refunds", () => {
    assert.deepEqual(readRefundEvent("refund.processed", { id: 123, transaction_reference: "ord_x", status: "processed" }), {
      status: "processed",
      transactionRef: "ord_x",
      refundId: "123",
      reason: null,
    });
    const failed = readRefundEvent("refund.failed", { transaction: { reference: "ord_y" }, refund_reference: "RF1", reason: "Account closed" });
    assert.deepEqual(failed, { status: "failed", transactionRef: "ord_y", refundId: "RF1", reason: "Account closed" });
  });
  it("ignores refunds still in progress, and junk", () => {
    assert.equal(readRefundEvent("refund.pending", { id: 1 }), null);
    assert.equal(readRefundEvent("refund.processing", { id: 1 }), null);
    assert.equal(readRefundEvent("refund.processed", null), null);
    assert.equal(readRefundEvent("refund.processed", "x"), null);
  });
  it("a payload without the fields gives nulls, never a wrong match", () => {
    assert.deepEqual(readRefundEvent("refund.processed", { amount: 100 }), { status: "processed", transactionRef: null, refundId: null, reason: null });
  });
});

describe("customerRefundSms", () => {
  it("names the amount, the order and the note, in one text", () => {
    const sms = customerRefundSms("Ama's Bakes", { number: 42 }, 2_550, "Sorry, the meat pies were sold out");
    assert.match(sms, /GHS ?25\.50|GH.?25\.50/);
    assert.match(sms, /#42/);
    assert.match(sms, /meat pies/);
    assert.ok(sms.length <= 160, `${sms.length} chars`);
  });
});

describe("canPayOnlineInstead", () => {
  const order = { paymentStatus: "on_fulfillment", status: "pending", totalMinor: 100 };
  const shop = { payments: { online: true }, subaccount: "ACCT_1" };
  it("open pay-later orders at shops taking online payments", () => {
    assert.equal(canPayOnlineInstead(order, shop), true);
    assert.equal(canPayOnlineInstead({ ...order, status: "ready" }, { payments: { online: true }, hasPayout: true }), true);
  });
  it("not when paid, finished, free, or the shop can't take payments", () => {
    assert.equal(canPayOnlineInstead({ ...order, paymentStatus: "paid" }, shop), false);
    assert.equal(canPayOnlineInstead({ ...order, paymentStatus: "awaiting" }, shop), false);
    for (const status of ["completed", "cancelled", "refunded"]) assert.equal(canPayOnlineInstead({ ...order, status }, shop), false);
    assert.equal(canPayOnlineInstead({ ...order, totalMinor: 0 }, shop), false);
    assert.equal(canPayOnlineInstead(order, { payments: { online: false }, subaccount: "ACCT_1" }), false);
    assert.equal(canPayOnlineInstead(order, { payments: { online: true }, subaccount: null }), false);
  });
});

describe("merchantPaidOnlineSms", () => {
  it("tells the shop not to take money again", () => {
    const sms = merchantPaidOnlineSms({ number: 7, totalMinor: 1500, booking: null });
    assert.match(sms, /Order #7 is now paid online \(GHS 15\.00\)\. Don't collect money/);
  });
});

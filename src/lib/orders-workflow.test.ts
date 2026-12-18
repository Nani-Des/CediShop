import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  customerReceivedSms,
  customerStatusSms,
  escapeHtml,
  merchantNewOrderEmail,
  merchantNewOrderSms,
  smsMoney,
  smsRecipient,
  toGsm,
  type MessageOrder,
} from "./messages";
import { actionLabel, allowedTransitions, canTransition, cancelledStatus, progressSteps, statusLabel } from "./order-status";

// Every character in GSM-7 (basic set) — anything else makes an SMS cost double.
const GSM = /^[\n\r !"#$%&'()*+,\-./0-9:;<=>?@A-Z_a-z£¥èéùìòÇØøÅåÄÖÑÜ§¿äöñüà]*$/;

describe("order workflow", () => {
  it("moves New → Preparing → Ready → Completed", () => {
    assert.deepEqual(allowedTransitions("pending", "on_fulfillment"), ["processing", "cancelled"]);
    assert.deepEqual(allowedTransitions("processing", "paid"), ["ready", "cancelled"]);
    assert.deepEqual(allowedTransitions("ready", "on_fulfillment"), ["completed", "cancelled"]);
  });

  it("can't skip steps or reopen finished orders", () => {
    assert.equal(canTransition("pending", "completed", "on_fulfillment"), false);
    assert.equal(canTransition("pending", "ready", "paid"), false);
    assert.deepEqual(allowedTransitions("completed", "paid"), []);
    assert.deepEqual(allowedTransitions("cancelled", "on_fulfillment"), []);
    assert.deepEqual(allowedTransitions("refunded", "paid"), []);
  });

  it("can't act on an online order that isn't paid yet", () => {
    assert.deepEqual(allowedTransitions("pending", "awaiting"), []);
  });

  it("cancelling a paid online order means refunding it", () => {
    assert.equal(cancelledStatus("paid"), "refunded");
    assert.equal(cancelledStatus("on_fulfillment"), "cancelled");
  });

  it("words depend on pickup vs delivery", () => {
    assert.equal(statusLabel("ready", "delivery"), "Out for delivery");
    assert.equal(statusLabel("ready", "pickup"), "Ready for pickup");
    assert.equal(actionLabel("completed", "delivery"), "Mark delivered");
    assert.equal(actionLabel("ready", "pickup"), "Mark ready for pickup");
  });

  it("progress tracker marks steps done up to the current one", () => {
    const steps = progressSteps("processing", "delivery");
    assert.deepEqual(
      steps.map((s) => [s.label, s.done, s.current]),
      [
        ["Received", true, false],
        ["Preparing", true, true],
        ["On its way", false, false],
        ["Delivered", false, false],
      ],
    );
  });
});

const order: MessageOrder = {
  number: 1042,
  totalMinor: 4550,
  customerName: "Esi Mensah",
  customerPhone: "0241234567",
  deliveryMethod: "delivery",
  deliveryAddress: "Volta Hall, room 7",
  notes: "Less pepper",
  paid: false,
  items: [
    { name: "Meat pie", quantity: 2, unitPriceMinor: 1500 },
    { name: "Chin chin", quantity: 1, unitPriceMinor: 1050 },
  ],
};

describe("SMS", () => {
  it("formats money without the ₵ sign", () => {
    assert.equal(smsMoney(4550), "GHS 45.50");
  });

  it("normalises recipients to 233…", () => {
    assert.equal(smsRecipient("0241234567"), "233241234567");
    assert.equal(smsRecipient("233241234567"), "233241234567");
    assert.equal(smsRecipient("+233 24 123 4567"), "233241234567");
    assert.equal(smsRecipient("12345"), null);
    assert.equal(smsRecipient(null), null);
  });

  it("strips characters that would make a text Unicode", () => {
    assert.equal(toGsm("Kofi’s “best” pies — 2× GH₵5 🎉"), `Kofi's "best" pies - 2x GHS 5`);
  });

  it("merchant alert has the essentials and stays plain text", () => {
    const text = merchantNewOrderSms(order);
    assert.match(text, /New order #1042: 2x Meat pie, 1x Chin chin\. GHS 45\.50 pay on delivery\. Esi Mensah, 0241234567/);
    assert.match(text, GSM);
    assert.match(merchantNewOrderSms({ ...order, paid: true }), /PAID online/);
  });

  it("long item lists are clipped", () => {
    const many = { ...order, items: Array.from({ length: 12 }, (_, i) => ({ name: `Cake number ${i}`, quantity: 1, unitPriceMinor: 100 })) };
    assert.ok(merchantNewOrderSms(many).length < 220);
    assert.match(merchantNewOrderSms(many), /\.\.\./);
  });

  it("customer confirmation includes receipt link", () => {
    const text = customerReceivedSms("Kofi Bakes", order, "https://kofibakes.cedishop.com/order/abc");
    assert.match(text, /^Kofi Bakes: thanks Esi, we got your order #1042 \(GHS 45\.50\)/);
    assert.match(text, /Receipt: https:\/\/kofibakes\.cedishop\.com\/order\/abc$/);
    assert.match(text, GSM);
  });

  it("status texts per step", () => {
    assert.match(customerStatusSms("Kofi Bakes", order, "processing")!, /#1042 is confirmed and being prepared/);
    assert.match(customerStatusSms("Kofi Bakes", order, "ready")!, /on its way to you/);
    assert.equal(
      customerStatusSms("Kofi Bakes", { ...order, deliveryMethod: "pickup" }, "ready", { pickupInstructions: "Legon Hall Annex B, room 12" }),
      "Kofi Bakes: your order #1042 is ready for pickup. Legon Hall Annex B, room 12",
    );
    assert.equal(customerStatusSms("Kofi Bakes", order, "completed"), null, "no text for completed");
  });

  it("cancellation explains the reason and the refund", () => {
    assert.equal(customerStatusSms("Kofi Bakes", order, "cancelled", { reason: "Out of meat pies" }), "Kofi Bakes: sorry, your order #1042 was cancelled. Reason: Out of meat pies.");
    assert.match(customerStatusSms("Kofi Bakes", order, "refunded")!, /Your GHS 45\.50 refund is on its way/);
  });
});

describe("merchant email", () => {
  it("lists items, total, customer and a link", () => {
    const mail = merchantNewOrderEmail("Kofi Bakes", order, "https://app.cedishop.com/orders/abc");
    assert.equal(mail.subject, "New order #1042 — GHS 45.50");
    assert.match(mail.text, /2 × Meat pie — GHS 30\.00/);
    assert.match(mail.text, /Deliver to: Volta Hall, room 7/);
    assert.match(mail.html, /href="https:\/\/app\.cedishop\.com\/orders\/abc"/);
  });

  it("escapes what customers typed", () => {
    const mail = merchantNewOrderEmail("Kofi Bakes", { ...order, customerName: "<script>x</script>", notes: `"hi" & bye` }, "https://x");
    assert.ok(!mail.html.includes("<script>"));
    assert.match(mail.html, /&lt;script&gt;/);
    assert.equal(escapeHtml(`a&b"c'`), "a&amp;b&quot;c&#39;");
  });
});

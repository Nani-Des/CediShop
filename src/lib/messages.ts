import type { OrderStatus } from "./order-status";

/*
 * SMS and email wording (pure functions, unit-tested).
 *
 * SMS: plain GSM-7 text only. One character outside it (₵, curly quotes, emoji)
 * switches the whole message to Unicode, which halves its length (70 chars per
 * part instead of 160) and doubles what it costs. So money is "GHS 45.00".
 */

export type MessageOrder = {
  number: number;
  totalMinor: number;
  customerName: string;
  customerPhone: string;
  deliveryMethod: string | null;
  deliveryAddress?: string | null;
  notes?: string | null;
  paid: boolean;
  items: { name: string; quantity: number; unitPriceMinor: number }[];
};

export function smsMoney(minor: number) {
  return `GHS ${(minor / 100).toFixed(2)}`;
}

/** Any Ghana number we store ("0241234567" or "233241234567") → "233241234567" for the SMS API. */
export function smsRecipient(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  const national = digits.startsWith("233") ? `0${digits.slice(3)}` : digits;
  return /^0[235]\d{8}$/.test(national) ? `233${national.slice(1)}` : null;
}

/** Swap common non-GSM characters for plain ones and drop anything else outside GSM-7. */
export function toGsm(text: string) {
  return text
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/×/g, "x")
    .replace(/GH₵\s?|₵\s?/g, "GHS ")
    .replace(/[^\n\r !"#$%&'()*+,\-./0-9:;<=>?@A-Z_a-z£¥èéùìòÇØøÅåÄÖÑÜ§¿äöñüà]/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

function clip(text: string, max: number) {
  return text.length <= max ? text : `${text.slice(0, max - 3).trimEnd()}...`;
}

function itemsLine(items: MessageOrder["items"], max = 70) {
  return clip(items.map((i) => `${i.quantity}x ${i.name}`).join(", "), max);
}

const firstName = (name: string) => name.trim().split(/\s+/)[0];
const how = (o: MessageOrder) => (o.deliveryMethod === "delivery" ? "delivery" : "pickup");

// ─── To the merchant ────────────────────────────────────────────────────────

export function merchantNewOrderSms(o: MessageOrder) {
  return toGsm(
    `New order #${o.number}: ${itemsLine(o.items)}. ${smsMoney(o.totalMinor)} ${o.paid ? "PAID online" : "pay on " + how(o)}. ` +
      `${o.customerName}, ${o.customerPhone}. Open CediShop to accept it.`,
  );
}

export function merchantNewOrderEmail(shopName: string, o: MessageOrder, orderUrl: string) {
  const subject = `New order #${o.number} — ${smsMoney(o.totalMinor)}${o.paid ? " (paid)" : ""}`;
  const rows = o.items.map((i) => `${i.quantity} × ${i.name} — ${smsMoney(i.unitPriceMinor * i.quantity)}`);
  const lines = [
    `You have a new order on ${shopName}.`,
    "",
    ...rows,
    `Total: ${smsMoney(o.totalMinor)} — ${o.paid ? "paid online" : `customer pays on ${how(o)}`}`,
    "",
    `Customer: ${o.customerName}, ${o.customerPhone}`,
    o.deliveryMethod === "delivery" ? `Deliver to: ${o.deliveryAddress ?? ""}` : "Pickup",
    ...(o.notes ? [`Note: ${o.notes}`] : []),
    "",
    `Open the order: ${orderUrl}`,
  ];
  const e = escapeHtml;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">
<p>You have a new order on <strong>${e(shopName)}</strong>.</p>
<h2 style="font-size:18px;margin:16px 0 8px">Order #${o.number}</h2>
<ul style="padding-left:18px;margin:0">${rows.map((r) => `<li>${e(r)}</li>`).join("")}</ul>
<p><strong>Total: ${e(smsMoney(o.totalMinor))}</strong> — ${o.paid ? "paid online ✅" : `customer pays on ${how(o)}`}</p>
<p>Customer: ${e(o.customerName)}, <a href="tel:${e(o.customerPhone)}">${e(o.customerPhone)}</a><br>
${o.deliveryMethod === "delivery" ? `Deliver to: ${e(o.deliveryAddress ?? "")}` : "Pickup"}${o.notes ? `<br>Note: ${e(o.notes)}` : ""}</p>
<p><a href="${e(orderUrl)}" style="display:inline-block;background:#059669;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open the order</a></p>
</div>`;
  return { subject, text: lines.join("\n"), html };
}

// ─── To the customer ────────────────────────────────────────────────────────

export function customerReceivedSms(shopName: string, o: MessageOrder, receiptUrl: string) {
  return toGsm(
    `${shopName}: thanks ${firstName(o.customerName)}, we got your order #${o.number} (${smsMoney(o.totalMinor)}${o.paid ? ", paid" : ""}). ` +
      `We'll text you when it's ready. Receipt: ${receiptUrl}`,
  );
}

/** Text for a status change, or null when that change isn't worth an SMS. */
export function customerStatusSms(
  shopName: string,
  o: Pick<MessageOrder, "number" | "deliveryMethod" | "totalMinor">,
  status: OrderStatus,
  extra: { pickupInstructions?: string | null; reason?: string | null } = {},
): string | null {
  const n = `#${o.number}`;
  switch (status) {
    case "processing":
      return toGsm(`${shopName}: your order ${n} is confirmed and being prepared.`);
    case "ready":
      return toGsm(
        o.deliveryMethod === "delivery"
          ? `${shopName}: your order ${n} is on its way to you.`
          : `${shopName}: your order ${n} is ready for pickup.${extra.pickupInstructions ? " " + clip(extra.pickupInstructions, 90) : ""}`,
      );
    case "cancelled":
    case "refunded":
      return toGsm(
        `${shopName}: sorry, your order ${n} was cancelled.` +
          (extra.reason ? ` Reason: ${clip(extra.reason, 80)}.` : "") +
          (status === "refunded" ? ` Your ${smsMoney(o.totalMinor)} refund is on its way and can take a few working days.` : ""),
      );
    default:
      return null;
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

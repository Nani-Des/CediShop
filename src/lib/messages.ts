import { payLaterWhen, type OrderStatus } from "./order-status";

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
  discount?: { code: string; amountMinor: number } | null;
  items: { name: string; quantity: number; unitPriceMinor: number }[];
  /** Bookings only: "Sat 19 Dec, 10:00" and where it happens. */
  booking?: { when: string; where: string } | null;
};

/** A finished message: an SMS text or an email. */
export type MessageContent = { text: string } | { subject: string; html: string; text: string };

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
/** "PAID online", "pay on pickup", or nothing to pay after a discount. */
const paySms = (o: MessageOrder) => (o.paid ? "PAID online" : o.totalMinor === 0 ? "nothing to pay" : `pay ${payLaterWhen(o.deliveryMethod)}`);
const payEmail = (o: MessageOrder) => (o.paid ? "paid online" : o.totalMinor === 0 ? "nothing to pay" : `customer pays ${payLaterWhen(o.deliveryMethod)}`);

// ─── To the merchant ────────────────────────────────────────────────────────

export function merchantNewOrderSms(o: MessageOrder) {
  if (o.booking) {
    return toGsm(
      `New booking #${o.number}: ${clip(o.items[0]?.name ?? "Service", 50)}, ${o.booking.when}. ${smsMoney(o.totalMinor)} ${paySms(o)}. ` +
        `${o.customerName}, ${o.customerPhone}. Open CediShop to accept it.`,
    );
  }
  return toGsm(
    `New order #${o.number}: ${itemsLine(o.items)}. ${smsMoney(o.totalMinor)} ${paySms(o)}. ` +
      `${o.customerName}, ${o.customerPhone}. Open CediShop to accept it.`,
  );
}

export function merchantNewOrderEmail(shopName: string, o: MessageOrder, orderUrl: string) {
  const noun = o.booking ? "booking" : "order";
  const place = o.booking
    ? `When: ${o.booking.when}. Where: ${o.booking.where}`
    : o.deliveryMethod === "delivery"
      ? `Deliver to: ${o.deliveryAddress ?? ""}`
      : "Pickup";
  const subject = `New ${noun} #${o.number} — ${smsMoney(o.totalMinor)}${o.paid ? " (paid)" : ""}`;
  const rows = o.items.map((i) => `${i.quantity} × ${i.name} — ${smsMoney(i.unitPriceMinor * i.quantity)}`);
  if (o.discount) rows.push(`Discount ${o.discount.code} — minus ${smsMoney(o.discount.amountMinor)}`);
  const lines = [
    `You have a new ${noun} on ${shopName}.`,
    "",
    ...rows,
    `Total: ${smsMoney(o.totalMinor)} — ${payEmail(o)}`,
    "",
    `Customer: ${o.customerName}, ${o.customerPhone}`,
    place,
    ...(o.notes ? [`Note: ${o.notes}`] : []),
    "",
    `Open the ${noun}: ${orderUrl}`,
  ];
  const e = escapeHtml;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">
<p>You have a new ${noun} on <strong>${e(shopName)}</strong>.</p>
<h2 style="font-size:18px;margin:16px 0 8px">${o.booking ? "Booking" : "Order"} #${o.number}</h2>
<ul style="padding-left:18px;margin:0">${rows.map((r) => `<li>${e(r)}</li>`).join("")}</ul>
<p><strong>Total: ${e(smsMoney(o.totalMinor))}</strong> — ${payEmail(o)}${o.paid ? " ✅" : ""}</p>
<p>Customer: ${e(o.customerName)}, <a href="tel:${e(o.customerPhone)}">${e(o.customerPhone)}</a><br>
${e(place)}${o.notes ? `<br>Note: ${e(o.notes)}` : ""}</p>
<p><a href="${e(orderUrl)}" style="display:inline-block;background:#059669;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open the ${noun}</a></p>
</div>`;
  return { subject, text: lines.join("\n"), html };
}

/** News about the shop itself (plan, suspension) rather than an order. */
export function merchantNotice(shopName: string, n: { subject: string; body: string; url: string; button: string }) {
  const e = escapeHtml;
  return {
    sms: toGsm(`CediShop: ${n.body} ${n.url}`),
    email: {
      subject: n.subject,
      text: `${n.body}\n\n${n.button}: ${n.url}`,
      html: `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#0f172a">
<h2 style="font-size:18px;margin:16px 0 8px">${e(shopName)}</h2>
<p>${e(n.body)}</p>
<p><a href="${e(n.url)}" style="display:inline-block;background:#059669;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${e(n.button)}</a></p>
</div>`,
    },
  };
}

// ─── To the customer ────────────────────────────────────────────────────────

export function customerReceivedSms(shopName: string, o: MessageOrder, receiptUrl: string) {
  if (o.booking) {
    return toGsm(
      `${shopName}: thanks ${firstName(o.customerName)}, we got your booking request #${o.number} for ${o.booking.when} (${smsMoney(o.totalMinor)}${o.paid ? ", paid" : ""}). ` +
        `We'll text you once it's confirmed. Details: ${receiptUrl}`,
    );
  }
  return toGsm(
    `${shopName}: thanks ${firstName(o.customerName)}, we got your order #${o.number} (${smsMoney(o.totalMinor)}${o.paid ? ", paid" : ""}). ` +
      `We'll text you when it's ready. Receipt: ${receiptUrl}`,
  );
}

/** The customer paid online from their receipt for an order meant to be paid on pickup/delivery. */
export function merchantPaidOnlineSms(o: Pick<MessageOrder, "number" | "totalMinor" | "booking">) {
  return toGsm(`${o.booking ? "Booking" : "Order"} #${o.number} is now paid online (${smsMoney(o.totalMinor)}). Don't collect money for it.`);
}

/** The shop refunded part of an order, or the rest of a finished one. */
export function customerRefundSms(shopName: string, o: Pick<MessageOrder, "number">, amountMinor: number, note: string) {
  return toGsm(`${shopName}: we've refunded ${smsMoney(amountMinor)} for order #${o.number}. ${clip(note.replace(/[.!\s]+$/, ""), 80)}. It can take a few working days to reach you.`);
}

/** The afternoon before a confirmed booking. */
export function customerReminderSms(shopName: string, o: Pick<MessageOrder, "items" | "booking">, shopPhone: string | null) {
  return toGsm(
    `${shopName}: reminder of ${clip(o.items[0]?.name ?? "your booking", 50)} tomorrow, ${o.booking?.when}. Where: ${clip(o.booking?.where ?? "", 90)}.` +
      (shopPhone ? ` Can't make it? Call ${shopPhone}` : ""),
  );
}

/** Text for a status change, or null when that change isn't worth an SMS. */
export function customerStatusSms(
  shopName: string,
  o: Pick<MessageOrder, "number" | "deliveryMethod" | "totalMinor" | "booking">,
  status: OrderStatus,
  extra: { pickupInstructions?: string | null; reason?: string | null } = {},
): string | null {
  const n = `#${o.number}`;
  const what = o.booking ? `booking ${n} for ${o.booking.when}` : `order ${n}`;
  if (o.booking && status === "processing") return toGsm(`${shopName}: your ${what} is confirmed. Where: ${clip(o.booking.where, 90)}`);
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
        `${shopName}: sorry, your ${what} was cancelled.` +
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

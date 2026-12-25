import { and, asc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, memberships, notifications, orderItems, orders, tenants, users } from "@/db/schema";
import { emailConfigured, sendEmail } from "@/lib/email";
import {
  customerReceivedSms,
  customerRefundSms,
  merchantPaidOnlineSms,
  customerReminderSms,
  customerStatusSms,
  merchantNewOrderEmail,
  merchantNewOrderSms,
  merchantNotice,
  smsRecipient,
  type MessageContent,
  type MessageOrder,
} from "@/lib/messages";
import { formatWhen, whereText } from "@/lib/booking";
import { formatDate, graceEnd } from "@/lib/plans";
import type { OrderStatus } from "@/lib/order-status";
import { appUrl, shopBaseUrl } from "@/lib/platform";
import { reportError } from "@/lib/monitoring/report";
import { isOurProblem, isTemporary, MAX_ATTEMPTS, retryDelay } from "@/lib/send-error";
import { sendSms, smsConfigured } from "@/lib/sms";

/*
 * Order alerts. Called from `after()` so they never slow down checkout or the
 * dashboard; each message is written to `notifications` (sent / failed /
 * skipped), which the order page shows. Messages that failed for a passing
 * reason are tried again (retryMessages). Alerts never throw; the two timed jobs may.
 */

async function loadOrder(orderId: string) {
  const [row] = await db
    .select({
      order: orders,
      shop: {
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        customDomain: tenants.customDomain,
        location: tenants.location,
        contactPhone: tenants.contactPhone,
        contactEmail: tenants.contactEmail,
        fulfillment: tenants.fulfillment,
      },
    })
    .from(orders)
    .innerJoin(tenants, eq(tenants.id, orders.tenantId))
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!row) return null;
  const [items, [booking]] = await Promise.all([
    db
      .select({ name: orderItems.name, quantity: orderItems.quantity, unitPriceMinor: orderItems.unitPriceMinor })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId)),
    db.select().from(bookings).where(eq(bookings.orderId, orderId)),
  ]);
  const message: MessageOrder = {
    number: row.order.number,
    totalMinor: row.order.totalMinor,
    customerName: row.order.customerName,
    customerPhone: row.order.customerPhone,
    deliveryMethod: row.order.deliveryMethod,
    deliveryAddress: row.order.deliveryAddress,
    notes: row.order.notes,
    paid: row.order.paymentStatus === "paid",
    discount: row.order.discountMinor > 0 ? { code: row.order.discountCode ?? "", amountMinor: row.order.discountMinor } : null,
    items,
    booking: booking ? { when: formatWhen(booking.startsAt), where: whereText(booking.location, row.shop.location, row.order.deliveryAddress) } : null,
  };
  return { ...row, message };
}

/** The address new-order emails go to: the shop's contact email, else its owner's login email. */
async function merchantEmail(tenantId: string, contactEmail: string | null) {
  if (contactEmail) return contactEmail;
  const [owner] = await db
    .select({ email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, "owner")))
    .limit(1);
  return owner?.email ?? null;
}

/** orderId is left out for news about the shop itself. */
type Log = { tenantId: string; orderId?: string; template: string };

type Channel = "sms" | "email";
type Result = { status: "sent" | "failed" | "skipped"; providerRef?: string | null; error?: string; nextAttemptAt?: Date | null };

/** One try at sending. `attempts` counts this one. */
async function attempt(channel: Channel, to: string, content: MessageContent, attempts: number): Promise<Result> {
  try {
    const providerRef = "html" in content ? await sendEmail({ to, ...content }) : await sendSms(to, content.text);
    return { status: "sent", providerRef };
  } catch (err) {
    if (isOurProblem(err)) await reportError(`notify/${channel}`, err);
    const delay = isTemporary(err) ? retryDelay(attempts) : null;
    return {
      status: "failed",
      error: (err as Error).message.slice(0, 500),
      nextAttemptAt: delay === null ? null : new Date(Date.now() + delay * 60_000),
    };
  }
}

async function deliver(log: Log, channel: Channel, to: string | null, shownRecipient: string, content: MessageContent, retry = true) {
  const configured = channel === "sms" ? smsConfigured() : emailConfigured();
  const result: Result = !to
    ? { status: "skipped", error: channel === "sms" ? "No valid phone number" : "No email address" }
    : !configured
      ? { status: "skipped", error: `${channel === "sms" ? "SMS" : "Email"} not configured` }
      : await attempt(channel, to, content, 1);
  const nextAttemptAt = (retry && result.nextAttemptAt) || null;
  try {
    await db.insert(notifications).values({ ...log, channel, recipient: shownRecipient, ...result, nextAttemptAt, content: nextAttemptAt && content });
  } catch (err) {
    await reportError("notify/record", err);
  }
}

function sms(log: Log, phone: string | null | undefined, text: string) {
  const to = smsRecipient(phone);
  return deliver(log, "sms", to, to ?? (phone || "—"), { text });
}

function email(log: Log, to: string | null, content: { subject: string; html: string; text: string }, retry = true) {
  return deliver(log, "email", to, to ?? "—", content, retry);
}

/** Texts that would be wrong or pointless by now, e.g. "being prepared" for an order that is already done. */
async function outOfDate(orderId: string, template: string) {
  const [order] = await db
    .select({ status: orders.status, startsAt: bookings.startsAt })
    .from(orders)
    .leftJoin(bookings, eq(bookings.orderId, orders.id))
    .where(eq(orders.id, orderId));
  if (!order) return true;
  const ended = order.status === "cancelled" || order.status === "refunded";
  if (template === "customer_received" || template === "merchant_new_order") return ended;
  if (template === "customer_reminder") return ended || !order.startsAt || order.startsAt <= new Date();
  return template !== `customer_${order.status}`;
}

/**
 * Every 10 minutes: tries failed messages again, up to 4 times in about an hour
 * and a half. Each is claimed first, so two runs never send the same one. If a
 * provider accepted a message but its answer got lost, the customer gets it twice;
 * that beats not at all.
 */
export async function retryMessages(limit = 50) {
  const due = db
    .select({ id: notifications.id })
    .from(notifications)
    .where(lte(notifications.nextAttemptAt, new Date()))
    .orderBy(asc(notifications.nextAttemptAt))
    .limit(limit)
    .for("update", { skipLocked: true });
  const claimed = await db
    .update(notifications)
    // If this run dies half-way, the next one takes over after 15 minutes.
    .set({ attempts: sql`${notifications.attempts} + 1`, nextAttemptAt: new Date(Date.now() + 15 * 60_000) })
    .where(inArray(notifications.id, due))
    .returning();

  const count = { sent: 0, failed: 0, skipped: 0 };
  for (const n of claimed) {
    const result: Result =
      !n.content || n.attempts > MAX_ATTEMPTS
        ? { status: "failed", error: n.error ?? undefined }
        : n.orderId && (await outOfDate(n.orderId, n.template))
          ? { status: "skipped", error: "No longer needed" }
          : await attempt(n.channel as Channel, n.recipient, n.content, n.attempts);
    count[result.status]++;
    const nextAttemptAt = result.nextAttemptAt ?? null;
    await db
      .update(notifications)
      .set({ status: result.status, providerRef: result.providerRef ?? null, error: result.error ?? null, nextAttemptAt, content: nextAttemptAt && n.content })
      .where(eq(notifications.id, n.id));
  }
  return count;
}

/** Every afternoon: texts customers whose confirmed booking is tomorrow (Ghana time, which is UTC). */
export async function remindBookings(now = new Date()) {
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  // Marked before sending, so running twice never texts twice.
  const due = await db
    .update(bookings)
    .set({ remindedAt: now })
    .from(orders)
    .where(
      and(
        eq(orders.id, bookings.orderId),
        eq(orders.status, "processing"),
        isNull(bookings.remindedAt),
        gte(bookings.startsAt, new Date(tomorrow)),
        lt(bookings.startsAt, new Date(tomorrow + 86_400_000)),
      ),
    )
    .returning({ orderId: bookings.orderId });
  for (let i = 0; i < due.length; i += 5) {
    await Promise.all(
      due.slice(i, i + 5).map(async ({ orderId }) => {
        try {
          const data = await loadOrder(orderId);
          if (!data) return;
          const { order, shop, message } = data;
          await sms({ tenantId: shop.id, orderId, template: "customer_reminder" }, order.customerPhone, customerReminderSms(shop.name, message, shop.contactPhone));
        } catch (err) {
          await reportError("notify/reminder", err);
        }
      }),
    );
  }
  return { reminded: due.length };
}

/**
 * A new order the shop should act on: placed (pay on pickup/delivery) or just
 * paid online. Merchant gets SMS + email; customer gets a confirmation SMS.
 */
export async function notifyNewOrder(orderId: string) {
  try {
    const data = await loadOrder(orderId);
    if (!data) return;
    const { order, shop, message } = data;
    const base = { tenantId: shop.id, orderId };
    const receiptUrl = `${shopBaseUrl(shop)}/order/${order.id}`;
    await Promise.all([
      sms({ ...base, template: "merchant_new_order" }, shop.contactPhone, merchantNewOrderSms(message)),
      email(
        { ...base, template: "merchant_new_order" },
        await merchantEmail(shop.id, shop.contactEmail),
        merchantNewOrderEmail(shop.name, message, appUrl(`/orders/${order.id}`)),
      ),
      sms({ ...base, template: "customer_received" }, order.customerPhone, customerReceivedSms(shop.name, message, receiptUrl)),
    ]);
  } catch (err) {
    await reportError("notify/new-order", err);
  }
}

async function notifyMerchant(tenantId: string, template: string, build: (shopName: string) => Parameters<typeof merchantNotice>[1]) {
  try {
    const [shop] = await db
      .select({ name: tenants.name, contactPhone: tenants.contactPhone, contactEmail: tenants.contactEmail })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    if (!shop) return;
    const content = merchantNotice(shop.name, build(shop.name));
    await Promise.all([
      sms({ tenantId, template }, shop.contactPhone, content.sms),
      email({ tenantId, template }, await merchantEmail(tenantId, shop.contactEmail), content.email),
    ]);
  } catch (err) {
    await reportError(`notify/${template}`, err);
  }
}

/** Pro is about to end, has ended, or the grace week after it is over. */
export function notifyPlan(tenantId: string, stage: "ending" | "grace" | "lapsed", endsAt: Date) {
  return notifyMerchant(tenantId, `plan_${stage}`, (shop) => ({
    subject: stage === "ending" ? "Your Pro plan ends soon" : stage === "grace" ? "Your Pro plan has ended" : "Your shop is now on the Free plan",
    body:
      stage === "ending"
        ? `Pro for ${shop} ends on ${formatDate(endsAt)}. Renew to keep the lower commission and your own domain.`
        : stage === "grace"
          ? `Pro for ${shop} has ended. Everything keeps working until ${formatDate(graceEnd(endsAt))}. Renew before then to keep it.`
          : `${shop} is now on the Free plan. Your shop stays open on its CediShop address. Renew any time to get Pro back.`,
    url: appUrl("/plan"),
    button: "See your plan",
  }));
}

export function notifyStatus(tenantId: string, suspended: boolean, reason: string | null) {
  return notifyMerchant(tenantId, suspended ? "shop_suspended" : "shop_restored", (shop) => ({
    subject: suspended ? `${shop} has been suspended` : `${shop} is open again`,
    body: suspended ? `${shop} has been suspended, so customers can't open it. Reason: ${reason}` : `${shop} is open to customers again.`,
    url: appUrl("/"),
    button: "Open your dashboard",
  }));
}

export async function notifyStaffInvite(tenantId: string, shopName: string, to: string, url: string) {
  const { email: content } = merchantNotice(shopName, {
    subject: `Help run ${shopName} on CediShop`,
    body: `You've been invited to help manage orders and products for ${shopName}. The invite is valid for 7 days.`,
    url,
    button: "Accept the invite",
  });
  // Not kept for another try: the link in it is a secret, and the owner can copy it.
  await email({ tenantId, template: "staff_invite" }, to, content, false);
}

/** "Pay online instead" went through: the shop mustn't take cash for it as well. */
export async function notifyPaidOnline(orderId: string) {
  try {
    const data = await loadOrder(orderId);
    if (!data) return;
    await sms({ tenantId: data.shop.id, orderId, template: "merchant_paid_online" }, data.shop.contactPhone, merchantPaidOnlineSms(data.message));
  } catch (err) {
    await reportError("notify/paid-online", err);
  }
}

/** The shop refunded part of an order (or the rest of a finished one). */
export async function notifyRefund(orderId: string, amountMinor: number, note: string) {
  try {
    const data = await loadOrder(orderId);
    if (!data) return;
    await sms({ tenantId: data.shop.id, orderId, template: "customer_refund" }, data.order.customerPhone, customerRefundSms(data.shop.name, data.message, amountMinor, note));
  } catch (err) {
    await reportError("notify/refund", err);
  }
}

/** The merchant moved an order along: tell the customer (when it's worth a text). */
export async function notifyStatusChange(orderId: string, status: OrderStatus, reason?: string | null) {
  try {
    const data = await loadOrder(orderId);
    if (!data) return;
    const { order, shop, message } = data;
    const text = customerStatusSms(shop.name, message, status, { pickupInstructions: shop.fulfillment?.pickup?.instructions, reason });
    if (!text) return;
    await sms({ tenantId: shop.id, orderId, template: `customer_${status}` }, order.customerPhone, text);
  } catch (err) {
    await reportError("notify/status", err);
  }
}

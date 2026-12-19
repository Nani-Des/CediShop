import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, memberships, notifications, orderItems, orders, tenants, users } from "@/db/schema";
import { emailConfigured, sendEmail } from "@/lib/email";
import {
  customerReceivedSms,
  customerStatusSms,
  merchantNewOrderEmail,
  merchantNewOrderSms,
  merchantNotice,
  smsRecipient,
  type MessageOrder,
} from "@/lib/messages";
import { formatWhen, whereText } from "@/lib/booking";
import { formatDate, graceEnd } from "@/lib/plans";
import type { OrderStatus } from "@/lib/order-status";
import { appUrl, shopBaseUrl } from "@/lib/platform";
import { sendSms, smsConfigured } from "@/lib/sms";

/*
 * Order alerts. Called from `after()` so they never slow down checkout or the
 * dashboard; every attempt is written to `notifications` (sent / failed /
 * skipped), which the order page shows. Nothing here throws.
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

async function record(log: Log & { channel: "sms" | "email"; recipient: string; status: "sent" | "failed" | "skipped"; providerRef?: string | null; error?: string }) {
  try {
    await db.insert(notifications).values({ ...log, providerRef: log.providerRef ?? null, error: log.error?.slice(0, 500) ?? null });
  } catch (err) {
    console.error("[notify] couldn't record notification", err);
  }
}

async function sms(log: Log, phone: string | null | undefined, text: string) {
  const to = smsRecipient(phone);
  if (!to) return record({ ...log, channel: "sms", recipient: phone || "—", status: "skipped", error: "No valid phone number" });
  if (!smsConfigured()) return record({ ...log, channel: "sms", recipient: to, status: "skipped", error: "SMS not configured" });
  try {
    const ref = await sendSms(to, text);
    await record({ ...log, channel: "sms", recipient: to, status: "sent", providerRef: ref });
  } catch (err) {
    await record({ ...log, channel: "sms", recipient: to, status: "failed", error: (err as Error).message });
  }
}

async function email(log: Log, to: string | null, content: { subject: string; html: string; text: string }) {
  if (!to) return record({ ...log, channel: "email", recipient: "—", status: "skipped", error: "No email address" });
  if (!emailConfigured()) return record({ ...log, channel: "email", recipient: to, status: "skipped", error: "Email not configured" });
  try {
    const ref = await sendEmail({ to, ...content });
    await record({ ...log, channel: "email", recipient: to, status: "sent", providerRef: ref });
  } catch (err) {
    await record({ ...log, channel: "email", recipient: to, status: "failed", error: (err as Error).message });
  }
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
    console.error(`[notify] new order ${orderId}`, err);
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
    console.error(`[notify] ${template} for ${tenantId}`, err);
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
  await email({ tenantId, template: "staff_invite" }, to, content);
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
    console.error(`[notify] status ${status} for ${orderId}`, err);
  }
}

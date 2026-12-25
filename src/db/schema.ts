import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { DEFAULT_FULFILLMENT, type Fulfillment } from "@/lib/fulfillment";
import { DEFAULT_PAYMENT_OPTIONS, type PaymentOptions, type PayoutAccount } from "@/lib/payments";
import { DEFAULT_BOOKING, type BookingSettings, type ServiceLocation } from "@/lib/booking";
import type { DnsRecord } from "@/lib/domains";
import type { DiscountKind } from "@/lib/discounts";
import type { MessageContent } from "@/lib/messages";
import type { ThemeColors, ThemeSection } from "@/lib/theme";

/*
 * Row Level Security is enabled on every table with no policies. Supabase
 * exposes the `public` schema through its Data API using the publishable key;
 * with RLS on and no policies, that API can read and write nothing. Our server
 * connects as the table owner, which bypasses RLS, so the app is unaffected.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
};

// ─── Enums ──────────────────────────────────────────────────────────────────

export const tenantStatus = pgEnum("tenant_status", ["pending", "active", "suspended"]);
export const tenantPlan = pgEnum("tenant_plan", ["free", "pro"]);
export const planPeriod = pgEnum("plan_period", ["month", "year"]);
export const memberRole = pgEnum("member_role", ["owner", "staff"]);
export const productType = pgEnum("product_type", ["good", "service"]);
export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "processing",
  /** Ready for pickup, or out for delivery. */
  "ready",
  "completed",
  "cancelled",
  "refunded",
]);
/**
 * on_fulfillment: customer pays the shop on pickup/delivery.
 * awaiting: online order, payment not confirmed yet (stock held for a while).
 * paid: Paystack confirmed the payment.
 */
export const paymentStatus = pgEnum("payment_status", ["on_fulfillment", "awaiting", "paid"]);

// ─── Tenants (shops) ────────────────────────────────────────────────────────

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Subdomain: `{slug}.cedishop.online`. Lowercase letters, digits, hyphens. */
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  tagline: text("tagline"),
  description: text("description"),
  /** Merchant-owned domain, e.g. `kofibakes.com`. Set only while it works; see `shop_domains`. */
  customDomain: text("custom_domain").unique(),
  status: tenantStatus("status").notNull().default("active"),
  /** Shown to the merchant while an admin has the shop suspended. */
  suspendedReason: text("suspended_reason"),
  /** As bought or given. It isn't reset when the time runs out: read it through `currentPlan()` / `currentPlanSql`. */
  plan: tenantPlan("plan").notNull().default("free"),
  /** When Pro ends; null on Pro means no end date. */
  planEndsAt: timestamp("plan_ends_at", { withTimezone: true }),
  /** The last plan reminder sent, as "<stage>:<end date>", so each goes out once. */
  planNotice: text("plan_notice"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  whatsapp: text("whatsapp"),
  location: text("location"),
  /** What the shop sells — used for onboarding defaults and (later) templates. */
  category: text("category"),
  currency: text("currency").notNull().default("GHS"),
  /** Paystack subaccount that receives this shop's share of online payments. */
  paystackSubaccountCode: text("paystack_subaccount_code"),
  /** Display details of the payout account (bank/MoMo name, last 4 digits). */
  payout: jsonb("payout").$type<PayoutAccount>(),
  /** Which payment choices checkout offers. Edited in Settings → Payments. */
  payments: jsonb("payments").$type<PaymentOptions>().notNull().default(DEFAULT_PAYMENT_OPTIONS),
  /** How customers can receive orders. Edited in Settings → Delivery & pickup. */
  fulfillment: jsonb("fulfillment").$type<Fulfillment>().notNull().default(DEFAULT_FULFILLMENT),
  /** Offer "Order on WhatsApp" in the cart (needs `whatsapp`). */
  whatsappOrders: boolean("whatsapp_orders").notNull().default(true),
  /** Opening hours and limits for booking services. Edited in Settings → Bookings. */
  booking: jsonb("booking").$type<BookingSettings>().notNull().default(DEFAULT_BOOKING),
  /** Next per-shop order number (#1001, #1002…). Incremented atomically at checkout. */
  nextOrderNumber: integer("next_order_number").notNull().default(1001),
  ...timestamps,
}).enableRLS();

/** A shop's own domain, from "add these DNS records" to live (src/db/domains.ts). */
export const shopDomains = pgTable(
  "shop_domains",
  {
    tenantId: uuid("tenant_id")
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Not unique: anyone can type a domain, only its real owner can finish connecting it. */
    domain: text("domain").notNull(),
    /** This shop's ownership code, published by the merchant as a TXT record. */
    token: text("token").notNull(),
    /** What the merchant must add at their registrar, as of the last check. */
    records: jsonb("records").$type<DnsRecord[]>().notNull().default([]),
    addedToVercel: boolean("added_to_vercel").notNull().default(false),
    /** Shown to the merchant when something other than missing records is wrong. */
    problem: text("problem"),
    checkedAt: timestamp("checked_at", { withTimezone: true }).defaultNow().notNull(),
    liveAt: timestamp("live_at", { withTimezone: true }),
    /** First failed check of a live domain; cleared when it recovers. */
    failingSince: timestamp("failing_since", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.domain)],
).enableRLS();

export const tenantThemes = pgTable("tenant_themes", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  template: text("template").notNull().default("classic"),
  /** Named palette from lib/theme PALETTES; `colors` holds the resolved values. */
  palette: text("palette").notNull().default("fresh"),
  logoUrl: text("logo_url"),
  bannerUrl: text("banner_url"),
  colors: jsonb("colors").$type<ThemeColors>().notNull(),
  font: text("font").notNull().default("sans"),
  sections: jsonb("sections").$type<ThemeSection[]>().notNull().default([]),
  updatedAt: timestamps.updatedAt,
}).enableRLS();

// ─── Merchants (platform users) ─────────────────────────────────────────────

/**
 * Merchant profiles. Login itself (passwords, sessions, email verification)
 * is handled by Supabase Auth in its own `auth.users` table. A database
 * trigger (see drizzle/*_auth_user_trigger.sql) creates the matching row here
 * whenever someone signs up, using the same id.
 */
export const users = pgTable("users", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  name: text("name"),
  phone: text("phone"),
  /** May open admin.cedishop.online. Only `npm run admin` changes this. */
  isAdmin: boolean("is_admin").notNull().default(false),
  ...timestamps,
}).enableRLS();

export const memberships = pgTable(
  "memberships",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("owner"),
    createdAt: timestamps.createdAt,
  },
  (t) => [primaryKey({ columns: [t.userId, t.tenantId] }), index().on(t.tenantId)],
).enableRLS();

// ─── Catalogue ──────────────────────────────────────────────────────────────

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamps.createdAt,
  },
  (t) => [uniqueIndex().on(t.tenantId, t.slug)],
).enableRLS();

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    type: productType("type").notNull().default("good"),
    /** Price in pesewas (GH₵ 1.00 = 100). */
    priceMinor: integer("price_minor").notNull(),
    compareAtPriceMinor: integer("compare_at_price_minor"),
    /** null = stock not tracked (e.g. services, made-to-order). */
    stock: integer("stock"),
    /** Services only: how long an appointment takes, and where it happens. */
    durationMinutes: integer("duration_minutes"),
    serviceLocation: text("service_location").$type<ServiceLocation>(),
    images: jsonb("images").$type<string[]>().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    isFeatured: boolean("is_featured").notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.tenantId, t.slug), index().on(t.tenantId, t.isActive)],
).enableRLS();

// ─── Customers & orders ─────────────────────────────────────────────────────

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    createdAt: timestamps.createdAt,
  },
  (t) => [uniqueIndex().on(t.tenantId, t.phone)],
).enableRLS();

export const discountCodes = pgTable(
  "discount_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Uppercase, no spaces (lib/discounts normalizeCode). */
    code: text("code").notNull(),
    kind: text("kind").$type<DiscountKind>().notNull(),
    /** Percent (1–100), or pesewas off. */
    value: integer("value").notNull(),
    minSubtotalMinor: integer("min_subtotal_minor").notNull().default(0),
    /** Null = no limit. Uses are counted from orders, see db/discounts.ts. */
    maxUses: integer("max_uses"),
    oncePerCustomer: boolean("once_per_customer").notNull().default(true),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamps.createdAt,
  },
  (t) => [uniqueIndex().on(t.tenantId, t.code)],
).enableRLS();

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Human-friendly per-shop number: #1001, #1002… */
    number: integer("number").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    /** Snapshot of who ordered — kept even if the customer record changes. */
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerEmail: text("customer_email"),
    status: orderStatus("status").notNull().default("pending"),
    subtotalMinor: integer("subtotal_minor").notNull(),
    deliveryFeeMinor: integer("delivery_fee_minor").notNull().default(0),
    /** Taken off the items (never off delivery), and the code as the customer knew it. */
    discountMinor: integer("discount_minor").notNull().default(0),
    discountCode: text("discount_code"),
    discountCodeId: uuid("discount_code_id").references(() => discountCodes.id, { onDelete: "set null" }),
    totalMinor: integer("total_minor").notNull(),
    paymentProvider: text("payment_provider"),
    paymentStatus: paymentStatus("payment_status").notNull().default("on_fulfillment"),
    /** Latest Paystack reference for this order (a new one per payment attempt). */
    paymentRef: text("payment_ref").unique(),
    /** CediShop's commission on an online order, in pesewas. */
    platformFeeMinor: integer("platform_fee_minor").notNull().default(0),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** Refunded so far, not counting refunds that failed. */
    refundedMinor: integer("refunded_minor").notNull().default(0),
    /** When a payment the customer never came back from was last checked with Paystack. */
    paymentCheckedAt: timestamp("payment_checked_at", { withTimezone: true }),
    deliveryMethod: text("delivery_method"),
    deliveryAddress: text("delivery_address"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.tenantId, t.number), index().on(t.tenantId, t.status), index().on(t.tenantId, t.createdAt), index().on(t.discountCodeId)],
).enableRLS();

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    /** Snapshot of name/price at purchase time — products can change later. */
    name: text("name").notNull(),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [index().on(t.orderId)],
).enableRLS();

/**
 * The reserved time of a booking. A booking is an order for one service
 * (orders.delivery_method = "booking"), so payment, refunds, alerts and
 * history work the same way; its status is the order's status.
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    location: text("location").$type<ServiceLocation>().notNull(),
    /** When the "it's tomorrow" text went out, so it goes out once. */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.tenantId, t.startsAt)],
).enableRLS();

/**
 * Money sent back through Paystack. `merchant`: the shop refunded (part of) an
 * order. `duplicate`: the customer paid twice and the extra payment went back.
 * Paystack finishes refunds later and tells us by webhook (db/refunds.ts).
 */
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    /** The Paystack payment being refunded. */
    transactionRef: text("transaction_ref").notNull(),
    paystackRefundId: text("paystack_refund_id"),
    amountMinor: integer("amount_minor").notNull(),
    kind: text("kind").$type<"merchant" | "duplicate">().notNull().default("merchant"),
    /** pending | processed | failed */
    status: text("status").$type<"pending" | "processed" | "failed">().notNull().default("pending"),
    /** For the customer: sent with the refund and shown on the receipt. */
    note: text("note"),
    failureReason: text("failure_reason"),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index().on(t.orderId),
    index().on(t.transactionRef),
    // A second payment is refunded once, however many times Paystack tells us about it.
    uniqueIndex("refunds_duplicate_once").on(t.transactionRef).where(sql`kind = 'duplicate'`),
  ],
).enableRLS();

/** What happened to an order, and who did it — shown as the order's history. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** placed | paid | status | refund */
    type: text("type").notNull(),
    /** The status the order moved to (for type "status"). */
    status: orderStatus("status"),
    note: text("note"),
    /** The merchant/staff member who did it; null for the customer or the system. */
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.orderId)],
).enableRLS();

/** Every SMS/email we try to send: what, to whom, and whether it went out. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // sms | email
    /** Which message, e.g. merchant_new_order, customer_ready. */
    template: text("template").notNull(),
    recipient: text("recipient").notNull(),
    /** sent | failed | skipped (no provider configured / no recipient) */
    status: text("status").notNull(),
    providerRef: text("provider_ref"),
    error: text("error"),
    /** Only while another try is planned: the message itself, and when. Cleared afterwards. */
    content: jsonb("content").$type<MessageContent>(),
    attempts: integer("attempts").notNull().default(1),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.orderId), index().on(t.tenantId, t.createdAt), index().on(t.nextAttemptAt)],
).enableRLS();

/** A merchant paying CediShop for Pro. `paidAt` is set once Paystack confirms it. */
export const planPayments = pgTable(
  "plan_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    period: planPeriod("period").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    reference: text("reference").notNull().unique(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** The time this payment bought. */
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.tenantId)],
).enableRLS();

export const staffInvites = pgTable(
  "staff_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Lowercase. Only this address can accept. */
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [uniqueIndex().on(t.tenantId, t.email)],
).enableRLS();

/** What admins did to a shop, and who. */
export const adminEvents = pgTable(
  "admin_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    adminId: uuid("admin_id").references(() => users.id, { onDelete: "set null" }),
    /** suspended | restored | plan */
    action: text("action").notNull(),
    note: text("note"),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.tenantId)],
).enableRLS();

/** Tries counted by src/db/rate-limit.ts. Keys are hashed; rows are deleted once they have run out. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetsAt: timestamp("resets_at", { withTimezone: true }).notNull(),
}).enableRLS();

export type Tenant = typeof tenants.$inferSelect;
export type TenantTheme = typeof tenantThemes.$inferSelect;
export type Product = typeof products.$inferSelect;
export type User = typeof users.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;

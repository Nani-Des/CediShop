import { z } from "zod";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "./cart-limits";
import { DAY_NAMES, dateKey, DURATIONS, type BookingSettings, type DayHours } from "./booking";
import { CODE_PATTERN, normalizeCode } from "./discounts";
import { MAX_ZONES, type DeliveryZone } from "./fulfillment";
import { parseCedis } from "./money";
import { isValidSlug } from "./platform";
import { FONT_NAMES, PALETTE_NAMES } from "./theme";

/**
 * Accepts 024 123 4567, 0241234567, +233241234567, 233 24 123 4567.
 * Returns the national form "0241234567", or null if it isn't a Ghana mobile number.
 */
export function normalizeGhanaPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  const national = digits.startsWith("233") ? `0${digits.slice(3)}` : digits;
  return /^0[235]\d{8}$/.test(national) ? national : null;
}

/** "0241234567" → "233241234567" (the format wa.me links need). */
export function toWhatsAppNumber(national: string) {
  return `233${national.slice(1)}`;
}

const ghanaPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeGhanaPhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a valid Ghana mobile number, e.g. 024 123 4567" });
      return z.NEVER;
    }
    return n;
  });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .transform((v) => v || null);

export const SHOP_CATEGORIES = {
  food: "Food & drinks",
  fashion: "Fashion & accessories",
  beauty: "Beauty & hair",
  electronics: "Phones & electronics",
  services: "Services (tutoring, photography…)",
  crafts: "Art & crafts",
  other: "Something else",
} as const;

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  phone: ghanaPhone,
  password: z.string().min(8, "Use at least 8 characters").max(200),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z.string().min(1, "Enter your password"),
});

export const emailSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
});

export const newPasswordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(200),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match", path: ["confirm"] });

export const shopSchema = z.object({
  name: z.string().trim().min(2, "Enter your shop's name").max(60),
  tagline: optionalText(120),
  description: optionalText(1000),
  category: z.enum(Object.keys(SHOP_CATEGORIES) as [keyof typeof SHOP_CATEGORIES], "Pick a category"),
  contactPhone: ghanaPhone,
  whatsapp: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = normalizeGhanaPhone(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Enter a valid Ghana WhatsApp number" });
        return z.NEVER;
      }
      return toWhatsAppNumber(n);
    }),
  location: optionalText(120),
  palette: z.enum(PALETTE_NAMES as [string, ...string[]]),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
  font: z.enum(FONT_NAMES as [string, ...string[]]),
});

export const newShopSchema = shopSchema.extend({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, "3–32 lowercase letters, numbers or hyphens (and not a reserved word)"),
});

/** Shape every form action returns, consumed by useActionState on the client. */
export type FormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
};

export function formValues(formData: FormData, omit: string[] = []) {
  const values: Record<string, string> = {};
  for (const [k, v] of formData) if (typeof v === "string" && !omit.includes(k) && !k.startsWith("$")) values[k] = v;
  return values;
}

export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 32)
    .replace(/-$/, "");
}

// ─── Catalogue ──────────────────────────────────────────────────────────────

/** Most images a product can have. */
export const MAX_PRODUCT_IMAGES = 6;

const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

const cedis = (label: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      const minor = parseCedis(v);
      if (minor === null) {
        ctx.addIssue({ code: "custom", message: `Enter the ${label} in cedis, e.g. 25 or 12.50` });
        return z.NEVER;
      }
      if (minor > 100_000_000) {
        ctx.addIssue({ code: "custom", message: "That's more than GH₵1,000,000 — check the amount" });
        return z.NEVER;
      }
      return minor;
    });

export const productSchema = z
  .object({
    name: z.string().trim().min(2, "Give the product a name").max(120, "Keep it under 120 characters"),
    description: optionalText(2000),
    type: z.enum(["good", "service"], "Choose product or service"),
    price: cedis("price"),
    compareAtPrice: cedis("original price"),
    trackStock: checkbox,
    stock: z.string().trim(),
    // Services only (not on the page for goods).
    durationMinutes: z.coerce.number().optional(),
    serviceLocation: z.enum(["shop", "customer", "online"], "Choose where it happens").optional(),
    categoryId: z
      .string()
      .trim()
      .transform((v) => v || null)
      .pipe(z.uuid("Pick a category").nullable()),
    isActive: checkbox,
    isFeatured: checkbox,
  })
  .transform((v, ctx) => {
    if (v.price === null || v.price < 10) {
      ctx.addIssue({ code: "custom", path: ["price"], message: "Enter a price of at least GH₵0.10" });
      return z.NEVER;
    }
    if (v.compareAtPrice !== null && v.compareAtPrice <= v.price) {
      ctx.addIssue({
        code: "custom",
        path: ["compareAtPrice"],
        message: "The original price must be higher than the selling price (or leave it empty)",
      });
      return z.NEVER;
    }
    let stock: number | null = null;
    const service = v.type === "service";
    if (service && !DURATIONS.includes(v.durationMinutes ?? 0)) {
      ctx.addIssue({ code: "custom", path: ["durationMinutes"], message: "Choose how long it takes" });
      return z.NEVER;
    }
    if (v.trackStock && !service) {
      if (!/^\d{1,6}$/.test(v.stock)) {
        ctx.addIssue({ code: "custom", path: ["stock"], message: "Enter how many you have, e.g. 10" });
        return z.NEVER;
      }
      stock = Number(v.stock);
    }
    return {
      name: v.name,
      description: v.description,
      type: v.type,
      categoryId: v.categoryId,
      isActive: v.isActive,
      isFeatured: v.isFeatured,
      priceMinor: v.price,
      compareAtPriceMinor: v.compareAtPrice,
      stock,
      durationMinutes: service ? v.durationMinutes! : null,
      serviceLocation: service ? (v.serviceLocation ?? "shop") : null,
    };
  });

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Enter a category name").max(40, "Keep it under 40 characters"),
});

/** URL-safe identifier for products/categories. Longer than shop slugs; falls back to "item". */
export function itemSlug(input: string) {
  return (
    input
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 60)
      .replace(/-$/, "") || "item"
  );
}

// ─── Design (storefront theme) ──────────────────────────────────────────────

const sectionText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => v || undefined);

const sectionBase = { hidden: z.boolean().optional(), heading: sectionText(80) };

/** The Design page posts sections as JSON; this is the only shape we store. */
export const sectionsSchema = z
  .array(
    z.discriminatedUnion("type", [
      z.object({ type: z.literal("hero"), ...sectionBase, subheading: sectionText(160), ctaLabel: sectionText(30) }),
      z.object({ type: z.literal("featured"), ...sectionBase }),
      z.object({ type: z.literal("categories"), ...sectionBase }),
      z.object({ type: z.literal("all-products"), ...sectionBase }),
      z.object({ type: z.literal("about"), ...sectionBase }),
      z.object({ type: z.literal("contact"), ...sectionBase }),
    ]),
  )
  .max(12)
  .refine((list) => new Set(list.map((s) => s.type)).size === list.length, "Each section can appear once");

export const designSchema = z.object({
  template: z.enum(["classic", "bold", "minimal"], "Pick a template"),
  sections: z.string().transform((raw, ctx) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      ctx.addIssue({ code: "custom", message: "Sections couldn't be read — reload and try again." });
      return z.NEVER;
    }
    const result = sectionsSchema.safeParse(parsed);
    if (!result.success) {
      ctx.addIssue({ code: "custom", message: result.error.issues[0]?.message ?? "Invalid sections" });
      return z.NEVER;
    }
    return result.data;
  }),
});

// ─── Checkout & fulfillment ─────────────────────────────────────────────────

export { MAX_CART_LINES, MAX_LINE_QUANTITY } from "./cart-limits";

/** For inputs that are only on the page sometimes (hidden when their option is off). */
const sometimes = <T extends z.ZodType>(schema: T) => z.preprocess((v) => v ?? "", schema);

export const cartItemsSchema = z
  .array(
    z.object({
      productId: z.uuid(),
      quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
    }),
  )
  .min(1, "Your cart is empty")
  .max(MAX_CART_LINES, `Orders are limited to ${MAX_CART_LINES} different items`)
  .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, "Duplicate items in cart");

/** What we ask every customer, for orders and bookings alike. */
const customerFields = {
  name: z.string().trim().min(2, "Enter your name").max(80),
  phone: ghanaPhone,
  email: sometimes(
    z
      .string()
      .trim()
      .toLowerCase()
      .transform((v) => v || null)
      .pipe(z.email("Enter a valid email, or leave it empty").nullable()),
  ),
  payment: z.enum(["online", "on_fulfillment"], "Choose how to pay").default("on_fulfillment"),
  // Only on the page when someone has to travel to the customer.
  address: sometimes(optionalText(300)),
  notes: sometimes(optionalText(500)),
  /** Discount code, only sent once applied. */
  code: sometimes(optionalText(40)),
  /** The total on the customer's screen, in pesewas. The order is refused if ours differs. */
  expectedTotal: z.coerce.number().int().nonnegative().optional(),
  /** Honeypot: hidden from people, filled in by spam bots. */
  website: z.string().max(0, "Spam check failed").optional(),
};

export const bookingSchema = z.object({
  ...customerFields,
  productId: z.uuid(),
  slot: sometimes(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a day and time")),
  /** What the customer saw, in pesewas — used to detect price changes. */
  expectedPrice: z.coerce.number().int().nonnegative(),
});
export type BookingInput = z.infer<typeof bookingSchema>;

export const checkoutSchema = z
  .object({
    ...customerFields,
    method: z.enum(["pickup", "delivery"], "Choose pickup or delivery"),
    /** Delivery area, when the shop has them. */
    zone: sometimes(optionalText(60)),
    items: z.string().transform((raw, ctx) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        ctx.addIssue({ code: "custom", message: "Your cart couldn't be read. Please refresh the page." });
        return z.NEVER;
      }
      const result = cartItemsSchema.safeParse(parsed);
      if (!result.success) {
        ctx.addIssue({ code: "custom", message: result.error.issues[0]?.message ?? "Invalid cart" });
        return z.NEVER;
      }
      return result.data;
    }),
    /** What the shopper saw in their cart, in pesewas — used to detect price changes. */
    expectedSubtotal: z.coerce.number().int().nonnegative(),
  })
  .superRefine((v, ctx) => {
    if (v.method === "delivery" && (!v.address || v.address.length < 5)) {
      ctx.addIssue({ code: "custom", path: ["address"], message: "Tell us where to deliver — hall, room, landmark" });
    }
  });

export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** The areas a merchant typed, or what is wrong with them. */
function parseZones(raw: string): DeliveryZone[] | string {
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {
    return "The areas couldn't be read. Please try again.";
  }
  const parsed = z.array(z.object({ name: z.string(), fee: z.string() })).max(MAX_ZONES).safeParse(rows);
  if (!parsed.success) return `You can add up to ${MAX_ZONES} areas.`;
  if (parsed.data.length === 0) return "Add at least one area.";

  const zones: DeliveryZone[] = [];
  for (const row of parsed.data) {
    const name = row.name.trim().replace(/\s+/g, " ");
    if (!name) return "Every area needs a name.";
    if (name.length > 60) return "Keep area names under 60 characters.";
    if (zones.some((other) => other.name.toLowerCase() === name.toLowerCase())) return `“${name}” is in the list twice.`;
    const feeMinor = row.fee.trim() ? parseCedis(row.fee) : 0;
    if (feeMinor === null || feeMinor > 1_000_000) return `Check the fee for “${name}”, e.g. 15 or 12.50.`;
    zones.push({ name, feeMinor });
  }
  return zones;
}

export const fulfillmentSchema = z
  .object({
    pickupEnabled: checkbox,
    pickupInstructions: sometimes(optionalText(300)),
    deliveryEnabled: checkbox,
    deliveryPricing: z.enum(["flat", "areas"]).catch("flat"),
    deliveryFee: sometimes(cedis("delivery fee")),
    /** JSON from the areas list: [{ name, fee }], fee as typed. */
    zones: sometimes(z.string()),
    deliveryNote: sometimes(optionalText(300)),
  })
  .superRefine((v, ctx) => {
    if (!v.pickupEnabled && !v.deliveryEnabled) {
      ctx.addIssue({ code: "custom", path: ["pickupEnabled"], message: "Offer at least one way to get orders" });
    }
    if (v.deliveryEnabled && v.deliveryPricing === "areas") {
      const zones = parseZones(v.zones);
      if (typeof zones === "string") ctx.addIssue({ code: "custom", path: ["zones"], message: zones });
    }
  })
  .transform((v) => ({
    pickup: { enabled: v.pickupEnabled, ...(v.pickupInstructions ? { instructions: v.pickupInstructions } : {}) },
    delivery: {
      enabled: v.deliveryEnabled,
      // Empty fee = free delivery.
      feeMinor: v.deliveryFee ?? 0,
      ...(v.deliveryEnabled && v.deliveryPricing === "areas" ? { zones: parseZones(v.zones) as DeliveryZone[] } : {}),
      ...(v.deliveryNote ? { note: v.deliveryNote } : {}),
    },
  }));

export const paymentOptionsSchema = z
  .object({ online: checkbox, onFulfillment: checkbox })
  .refine((v) => v.online || v.onFulfillment, { path: ["onFulfillment"], message: "Offer at least one way to pay" });

export const payoutSchema = z
  .object({
    type: z.enum(["mobile_money", "bank"], "Choose Mobile Money or bank account"),
    bankCode: z.string().trim().min(1, "Choose your network or bank").max(40),
    accountNumber: z.string().trim().max(40),
  })
  .transform((v, ctx) => {
    if (v.type === "mobile_money") {
      // Paystack expects the local 10-digit number: 0241234567.
      const phone = normalizeGhanaPhone(v.accountNumber);
      if (!phone) {
        ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter your Mobile Money number, e.g. 024 123 4567" });
        return z.NEVER;
      }
      return { ...v, accountNumber: phone };
    }
    const digits = v.accountNumber.replace(/[\s-]/g, "");
    if (!/^\d{6,20}$/.test(digits)) {
      ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter your account number (digits only)" });
      return z.NEVER;
    }
    return { ...v, accountNumber: digits };
  });

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, message)
    .transform(Number)
    .refine((n) => n >= min && n <= max, message);

/** Settings → Bookings. Days come as day0/open0/close0 … day6/open6/close6 (Sunday first). */
export const bookingSettingsSchema = z
  .looseObject({
    capacity: wholeNumber(1, 50, "Enter a number from 1 to 50"),
    noticeHours: wholeNumber(0, 168, "Enter hours from 0 to 168"),
    horizonDays: wholeNumber(1, 90, "Enter days from 1 to 90"),
    /** Comma-separated dates. */
    daysOff: z.string().max(4000).default(""),
  })
  .transform((v, ctx): BookingSettings => {
    const isTime = (t: unknown): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    const hours = DAY_NAMES.map((name, i): DayHours => {
      if (v[`day${i}`] !== "on") return null;
      const open = v[`open${i}`];
      const close = v[`close${i}`];
      if (!isTime(open) || !isTime(close) || close <= open) {
        ctx.addIssue({ code: "custom", path: ["hours"], message: `${name}: closing time must be after opening time` });
        return null;
      }
      return { open, close };
    });
    const today = dateKey(new Date());
    const daysOff = [...new Set(v.daysOff.split(",").filter((d) => z.iso.date().safeParse(d).success && d >= today))].sort();
    return { hours, capacity: v.capacity, noticeHours: v.noticeHours, horizonDays: v.horizonDays, daysOff };
  });

/** `today` is a date key: the last day can't be in the past. */
export const discountSchema = (today: string) =>
  z
    .object({
      code: z.string().transform(normalizeCode).pipe(z.string().regex(CODE_PATTERN, "Use 3 to 20 letters and numbers")),
      kind: z.enum(["percent", "amount"], "Choose percent or amount"),
      percent: sometimes(z.string().trim()),
      amount: sometimes(cedis("discount")),
      minSpend: sometimes(cedis("minimum spend")),
      maxUses: sometimes(z.string().trim().regex(/^([1-9]\d{0,5})?$/, "Enter a number from 1, or leave it empty")),
      endsOn: sometimes(z.union([z.literal(""), z.iso.date("Choose a date")])),
      oncePerCustomer: checkbox,
    })
    .superRefine((v, ctx) => {
      if (v.kind === "percent" && !/^([1-9]\d?|100)$/.test(v.percent)) {
        ctx.addIssue({ code: "custom", path: ["percent"], message: "Enter a whole number from 1 to 100" });
      }
      if (v.kind === "amount" && !v.amount) ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter how much it takes off" });
      if (v.endsOn && v.endsOn < today) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "Choose today or later" });
    })
    .transform((v) => ({
      code: v.code,
      kind: v.kind,
      value: v.kind === "percent" ? Number(v.percent) : (v.amount ?? 0),
      minSubtotalMinor: v.minSpend ?? 0,
      maxUses: v.maxUses ? Number(v.maxUses) : null,
      endsAt: v.endsOn ? new Date(`${v.endsOn}T23:59:59Z`) : null,
      oncePerCustomer: v.oncePerCustomer,
    }));
export type DiscountInput = z.infer<ReturnType<typeof discountSchema>>;

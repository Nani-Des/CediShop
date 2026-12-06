import { z } from "zod";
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

"use server";

import { and, asc, eq, like, max, ne, or } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { tenantTag } from "@/db/queries/storefront";
import { overLimit, TOO_MANY } from "@/db/rate-limit";
import { categories, products, tenantThemes } from "@/db/schema";
import { requireOwner, requireShop } from "@/lib/auth/dal";
import { cloudinaryConfig, signUpload } from "@/lib/cloudinary";
import { isTenantImageUrl, type UploadKind } from "@/lib/images";
import { DEFAULT_COLORS } from "@/lib/theme";
import {
  categorySchema,
  designSchema,
  formValues,
  itemSlug,
  MAX_PRODUCT_IMAGES,
  productSchema,
  type FormState,
} from "@/lib/validation";

/*
 * Catalogue Server Actions. Every one starts with requireShop()/requireOwner(),
 * which resolves the merchant's *own* active shop on the server, and every
 * query is filtered by that shop's id — ids sent by the browser are never
 * trusted on their own.
 */

const fieldErrors = (error: z.ZodError) => z.flattenError(error).fieldErrors as FormState["fieldErrors"];
const isUuid = (v: unknown): v is string => typeof v === "string" && z.uuid().safeParse(v).success;

/** Purge the storefront cache so shoppers see changes straight away, and re-render the dashboard page. */
const refreshStorefront = (tenantId: string) => {
  updateTag(tenantTag(tenantId));
  refresh();
};

// ─── Image uploads ──────────────────────────────────────────────────────────

export type UploadTicket = { url: string; fields: Record<string, string> } | { error: string };

/** A one-time signed permission to upload one image into this shop's folder. */
export async function getUploadTicket(kind: UploadKind): Promise<UploadTicket> {
  if (kind !== "products" && kind !== "branding") return { error: "Unknown upload type." };
  const { shop } = kind === "branding" ? await requireOwner() : await requireShop();
  if (await overLimit("uploadShop", shop.id)) return { error: TOO_MANY };
  const ticket = signUpload(shop.id, kind);
  return ticket ?? { error: "Image uploads aren't set up yet. Add your Cloudinary keys to .env.local (see README)." };
}

/** Image URLs from the form, keeping only this shop's own uploads. */
function readImages(formData: FormData, field: string, tenantId: string, kind: UploadKind, max: number) {
  const urls = formData.getAll(field).map(String).filter(Boolean);
  if (urls.length > max) return { error: `You can add up to ${max} photos.` };
  if (urls.length === 0) return { urls };
  const cloud = cloudinaryConfig()?.cloudName;
  if (!cloud || !urls.every((u) => isTenantImageUrl(u, cloud, tenantId, kind))) {
    return { error: "One of the photos couldn't be verified. Remove it and upload it again." };
  }
  return { urls: [...new Set(urls)] };
}

// ─── Products ───────────────────────────────────────────────────────────────

/** Create (no `id`) or update (with `id`) a product. */
export async function saveProduct(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireShop();
  const values = formValues(formData);
  const id = formData.get("id");
  if (id && !isUuid(id)) return { error: "That product doesn't exist.", values };

  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const data = parsed.data;

  const images = readImages(formData, "images", shop.id, "products", MAX_PRODUCT_IMAGES);
  if ("error" in images) return { fieldErrors: { images: [images.error!] }, values };

  // The category must be one of this shop's own.
  if (data.categoryId) {
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, data.categoryId), eq(categories.tenantId, shop.id)))
      .limit(1);
    if (!cat) return { fieldErrors: { categoryId: ["Pick one of your categories"] }, values };
  }

  const row = { ...data, images: images.urls };

  if (id) {
    const updated = await db
      .update(products)
      .set(row)
      .where(and(eq(products.id, id), eq(products.tenantId, shop.id)))
      .returning({ id: products.id });
    if (updated.length === 0) return { error: "That product doesn't exist any more.", values };
  } else {
    await insertWithUniqueSlug(shop.id, row);
  }

  refreshStorefront(shop.id);
  redirect(`/products?saved=${encodeURIComponent(data.name)}`);
}

type NewProduct = Omit<typeof products.$inferInsert, "tenantId" | "slug">;

/**
 * Product URLs come from the name: "Jollof Rice" → /p/jollof-rice. If the shop
 * already has one, use jollof-rice-2, -3… The slug never changes on edit, so
 * links shared on WhatsApp keep working.
 */
async function insertWithUniqueSlug(tenantId: string, row: NewProduct) {
  const base = itemSlug(row.name);
  const taken = new Set(
    (
      await db
        .select({ slug: products.slug })
        .from(products)
        .where(and(eq(products.tenantId, tenantId), or(eq(products.slug, base), like(products.slug, `${base}-%`))))
    ).map((r) => r.slug),
  );
  let n = 1;
  let slug = base;
  while (taken.has(slug)) slug = `${base}-${++n}`;

  try {
    await db.insert(products).values({ ...row, tenantId, slug });
  } catch (err) {
    // Two saves raced for the same slug: fall back to a random suffix.
    if (!isUniqueViolation(err)) throw err;
    await db.insert(products).values({ ...row, tenantId, slug: `${base}-${crypto.randomUUID().slice(0, 6)}` });
  }
}

export async function deleteProduct(formData: FormData) {
  const { shop } = await requireShop();
  const id = formData.get("id");
  if (isUuid(id)) {
    await db.delete(products).where(and(eq(products.id, id), eq(products.tenantId, shop.id)));
    refreshStorefront(shop.id);
  }
  redirect("/products?deleted=1");
}

/** Quick show/hide from the product list. */
export async function setProductVisibility(formData: FormData) {
  const { shop } = await requireShop();
  const id = formData.get("id");
  if (!isUuid(id)) return;
  await db
    .update(products)
    .set({ isActive: formData.get("isActive") === "true" })
    .where(and(eq(products.id, id), eq(products.tenantId, shop.id)));
  refreshStorefront(shop.id);
}

// ─── Categories ─────────────────────────────────────────────────────────────

export async function createCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireShop();
  const values = formValues(formData);
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const [{ last }] = await db
    .select({ last: max(categories.sortOrder) })
    .from(categories)
    .where(eq(categories.tenantId, shop.id));
  try {
    await db.insert(categories).values({
      tenantId: shop.id,
      name: parsed.data.name,
      slug: itemSlug(parsed.data.name),
      sortOrder: (last ?? -1) + 1,
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { fieldErrors: { name: ["You already have a category with that name"] }, values };
    throw err;
  }
  refreshStorefront(shop.id);
  return { ok: true, message: `Added “${parsed.data.name}”.` };
}

export async function renameCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireShop();
  const id = formData.get("id");
  const values = formValues(formData);
  if (!isUuid(id)) return { error: "That category doesn't exist." };
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const slug = itemSlug(parsed.data.name);
  const [clash] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.tenantId, shop.id), eq(categories.slug, slug), ne(categories.id, id)))
    .limit(1);
  if (clash) return { fieldErrors: { name: ["You already have a category with that name"] }, values };

  await db
    .update(categories)
    .set({ name: parsed.data.name, slug })
    .where(and(eq(categories.id, id), eq(categories.tenantId, shop.id)));
  refreshStorefront(shop.id);
  return { ok: true, message: "Renamed." };
}

/** Deleting a category keeps its products — they just become uncategorised. */
export async function deleteCategory(formData: FormData) {
  const { shop } = await requireShop();
  const id = formData.get("id");
  if (!isUuid(id)) return;
  await db.delete(categories).where(and(eq(categories.id, id), eq(categories.tenantId, shop.id)));
  refreshStorefront(shop.id);
}

/** Swap a category with its neighbour ("up" or "down"); renumbers so order is always clean. */
export async function moveCategory(formData: FormData) {
  const { shop } = await requireShop();
  const id = formData.get("id");
  const dir = formData.get("direction") === "up" ? -1 : 1;
  if (!isUuid(id)) return;

  await db.transaction(async (tx) => {
    const list = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.tenantId, shop.id))
      .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
    const i = list.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i === -1 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    for (const [sortOrder, c] of list.entries()) {
      await tx.update(categories).set({ sortOrder }).where(and(eq(categories.id, c.id), eq(categories.tenantId, shop.id)));
    }
  });
  refreshStorefront(shop.id);
}

// ─── Logo ───────────────────────────────────────────────────────────────────

export async function updateLogo(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const logo = readImages(formData, "logoUrl", shop.id, "branding", 1);
  if ("error" in logo) return { error: logo.error };
  const logoUrl = logo.urls[0] ?? null;

  await db
    .insert(tenantThemes)
    .values({ tenantId: shop.id, logoUrl, colors: shop.theme?.colors ?? DEFAULT_COLORS })
    .onConflictDoUpdate({ target: tenantThemes.tenantId, set: { logoUrl } });
  refreshStorefront(shop.id);
  return { ok: true, message: logoUrl ? "Logo saved — it's on your shop now." : "Logo removed." };
}

// ─── Design (template, sections, banner) ────────────────────────────────────

export async function updateDesign(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const parsed = designSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    return { error: errors?.sections?.[0] ?? errors?.template?.[0] ?? "Check the form and try again." };
  }
  const banner = readImages(formData, "bannerUrl", shop.id, "branding", 1);
  if ("error" in banner) return { error: banner.error };

  const { template, sections } = parsed.data;
  const bannerUrl = banner.urls[0] ?? null;
  await db
    .insert(tenantThemes)
    .values({ tenantId: shop.id, template, sections, bannerUrl, colors: shop.theme?.colors ?? DEFAULT_COLORS })
    .onConflictDoUpdate({ target: tenantThemes.tenantId, set: { template, sections, bannerUrl } });
  refreshStorefront(shop.id);
  return { ok: true, message: "Saved — your shop has the new look." };
}

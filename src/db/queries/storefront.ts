import { and, asc, count, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { escapeLike } from "@/db/like";
import { DEFAULT_BOOKING } from "@/lib/booking";
import { DEFAULT_FULFILLMENT } from "@/lib/fulfillment";
import { DEFAULT_PAYMENT_OPTIONS } from "@/lib/payments";
import { categories, products, tenants, tenantThemes } from "@/db/schema";
import { currentPlan } from "@/lib/plans";
import { DEFAULT_COLORS, DEFAULT_SECTIONS, isTemplate, type TemplateName } from "@/lib/theme";

/**
 * Public, read-only storefront queries. Every query is scoped by tenantId.
 * Results are cached and tagged `tenant:<id>` — the dashboard calls
 * revalidateTag(`tenant:<id>`) after edits so the storefront updates.
 */

export const tenantTag = (tenantId: string) => `tenant:${tenantId}`;
/** Covers "no such shop" answers too, which have no tenant to be tagged with. */
export const siteTag = (site: string) => `site:${site}`;

/** `site` is either a slug ("kofibakes") or a custom domain ("kofibakes.com"). */
export async function getShop(site: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(siteTag(site));

  const key = decodeURIComponent(site).toLowerCase();
  const isDomain = key.includes(".");

  const [row] = await db
    .select({ tenant: tenants, theme: tenantThemes })
    .from(tenants)
    .leftJoin(tenantThemes, eq(tenantThemes.tenantId, tenants.id))
    .where(and(isDomain ? eq(tenants.customDomain, key) : eq(tenants.slug, key), eq(tenants.status, "active")))
    .limit(1);

  if (!row) return null;
  cacheTag(tenantTag(row.tenant.id));

  const { tenant, theme } = row;
  return {
    id: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    tagline: tenant.tagline,
    description: tenant.description,
    plan: currentPlan(tenant.plan, tenant.planEndsAt),
    contactPhone: tenant.contactPhone,
    whatsapp: tenant.whatsapp,
    location: tenant.location,
    customDomain: tenant.customDomain,
    whatsappOrders: tenant.whatsappOrders,
    fulfillment: tenant.fulfillment ?? DEFAULT_FULFILLMENT,
    payments: tenant.payments ?? DEFAULT_PAYMENT_OPTIONS,
    booking: tenant.booking ?? DEFAULT_BOOKING,
    /** Only whether a payout account exists — account details never reach storefront code. */
    hasPayout: Boolean(tenant.paystackSubaccountCode),
    updatedAt: tenant.updatedAt,
    theme: {
      template: (theme && isTemplate(theme.template) ? theme.template : "classic") as TemplateName,
      logoUrl: theme?.logoUrl ?? null,
      bannerUrl: theme?.bannerUrl ?? null,
      colors: theme?.colors ?? DEFAULT_COLORS,
      font: theme?.font ?? "sans",
      sections: theme?.sections?.length ? theme.sections : DEFAULT_SECTIONS,
    },
  };
}

export type Shop = NonNullable<Awaited<ReturnType<typeof getShop>>>;

const productCard = {
  id: products.id,
  name: products.name,
  slug: products.slug,
  type: products.type,
  priceMinor: products.priceMinor,
  compareAtPriceMinor: products.compareAtPriceMinor,
  stock: products.stock,
  images: products.images,
  categoryId: products.categoryId,
};

export type ProductCard = {
  id: string;
  name: string;
  slug: string;
  type: "good" | "service";
  priceMinor: number;
  compareAtPriceMinor: number | null;
  stock: number | null;
  images: string[];
  categoryId: string | null;
};

export async function getProducts(tenantId: string, opts: { featuredOnly?: boolean; categoryId?: string } = {}) {
  "use cache";
  cacheLife("minutes");
  cacheTag(tenantTag(tenantId));

  return db
    .select(productCard)
    .from(products)
    .where(
      and(
        eq(products.tenantId, tenantId),
        eq(products.isActive, true),
        opts.featuredOnly ? eq(products.isFeatured, true) : undefined,
        opts.categoryId ? eq(products.categoryId, opts.categoryId) : undefined,
      ),
    )
    .orderBy(desc(products.isFeatured), asc(products.name));
}

/** Categories that have at least one visible product (empty ones aren't shown to shoppers). */
export async function getCategories(tenantId: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(tenantTag(tenantId));

  const visible = and(eq(products.tenantId, tenantId), eq(products.isActive, true));
  const [cats, covers] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name, slug: categories.slug, productCount: count(products.id) })
      .from(categories)
      .innerJoin(products, and(eq(products.categoryId, categories.id), visible))
      .where(eq(categories.tenantId, tenantId))
      .groupBy(categories.id)
      .orderBy(asc(categories.sortOrder), asc(categories.createdAt)),
    // One photo per category for its tile: from a featured product if possible.
    db
      .selectDistinctOn([products.categoryId], { categoryId: products.categoryId, images: products.images })
      .from(products)
      .where(and(visible, sql`jsonb_array_length(${products.images}) > 0`))
      .orderBy(products.categoryId, desc(products.isFeatured), asc(products.name)),
  ]);
  const coverOf = new Map(covers.map((c) => [c.categoryId, c.images[0]]));
  return cats.map((c) => ({ ...c, coverUrl: coverOf.get(c.id) ?? null }));
}

export type StoreCategory = Awaited<ReturnType<typeof getCategories>>[number];

/**
 * Shopper search over names and descriptions. Not cached: every query is
 * different, and it's a single indexed-by-tenant scan of one shop's products.
 */
export async function searchProducts(tenantId: string, q: string) {
  const term = `%${escapeLike(q)}%`;
  return db
    .select(productCard)
    .from(products)
    .where(
      and(
        eq(products.tenantId, tenantId),
        eq(products.isActive, true),
        or(ilike(products.name, term), ilike(products.description, term)),
      ),
    )
    .orderBy(desc(products.isFeatured), asc(products.name))
    .limit(60);
}

/** Up to 4 other products, preferring the same category. */
export async function getRelatedProducts(tenantId: string, productId: string, categoryId: string | null) {
  "use cache";
  cacheLife("minutes");
  cacheTag(tenantTag(tenantId));

  const rows = await db
    .select(productCard)
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.isActive, true), ne(products.id, productId)))
    .orderBy(desc(products.isFeatured), asc(products.name))
    .limit(24);
  const sameCategory = categoryId ? rows.filter((p) => p.categoryId === categoryId) : [];
  return [...sameCategory, ...rows.filter((p) => !sameCategory.includes(p))].slice(0, 4);
}

/** Everything a shop's sitemap.xml lists. */
export async function getSitemapEntries(tenantId: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(tenantTag(tenantId));

  const [items, cats] = await Promise.all([
    db
      .select({ slug: products.slug, updatedAt: products.updatedAt })
      .from(products)
      .where(and(eq(products.tenantId, tenantId), eq(products.isActive, true))),
    getCategories(tenantId),
  ]);
  return { products: items, categories: cats.map((c) => c.slug) };
}

export async function getProduct(tenantId: string, slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(tenantTag(tenantId));

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.slug, slug), eq(products.isActive, true)))
    .limit(1);
  return product ?? null;
}

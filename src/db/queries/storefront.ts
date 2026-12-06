import { and, asc, desc, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { categories, products, tenants, tenantThemes } from "@/db/schema";
import { DEFAULT_COLORS, DEFAULT_SECTIONS } from "@/lib/theme";

/**
 * Public, read-only storefront queries. Every query is scoped by tenantId.
 * Results are cached and tagged `tenant:<id>` — the dashboard calls
 * revalidateTag(`tenant:<id>`) after edits so the storefront updates.
 */

export const tenantTag = (tenantId: string) => `tenant:${tenantId}`;

/** `site` is either a slug ("kofibakes") or a custom domain ("kofibakes.com"). */
export async function getShop(site: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(`site:${site}`);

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
    plan: tenant.plan,
    contactPhone: tenant.contactPhone,
    whatsapp: tenant.whatsapp,
    location: tenant.location,
    theme: {
      template: theme?.template ?? "classic",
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

export async function getProducts(tenantId: string, opts: { featuredOnly?: boolean } = {}) {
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
      ),
    )
    .orderBy(desc(products.isFeatured), asc(products.name));
}

export async function getCategories(tenantId: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(tenantTag(tenantId));

  return db
    .select({ id: categories.id, name: categories.name, slug: categories.slug })
    .from(categories)
    .where(eq(categories.tenantId, tenantId))
    .orderBy(asc(categories.sortOrder));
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

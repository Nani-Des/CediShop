import { and, asc, count, desc, eq, ilike } from "drizzle-orm";
import { db } from "@/db";
import { categories, products } from "@/db/schema";

/**
 * Merchant-dashboard catalogue queries. Not cached (merchants must see their
 * own edits instantly) and always scoped by tenantId.
 */

export async function listProducts(tenantId: string, opts: { q?: string; categoryId?: string } = {}) {
  return db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      type: products.type,
      priceMinor: products.priceMinor,
      compareAtPriceMinor: products.compareAtPriceMinor,
      stock: products.stock,
      images: products.images,
      isActive: products.isActive,
      isFeatured: products.isFeatured,
      categoryName: categories.name,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(
      and(
        eq(products.tenantId, tenantId),
        opts.q ? ilike(products.name, `%${escapeLike(opts.q)}%`) : undefined,
        opts.categoryId ? eq(products.categoryId, opts.categoryId) : undefined,
      ),
    )
    .orderBy(desc(products.updatedAt));
}

export type ProductRow = Awaited<ReturnType<typeof listProducts>>[number];

export async function getProductForEdit(tenantId: string, id: string) {
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.id, id)))
    .limit(1);
  return product ?? null;
}

export async function listCategoriesWithCounts(tenantId: string) {
  return db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      sortOrder: categories.sortOrder,
      productCount: count(products.id),
    })
    .from(categories)
    .leftJoin(products, eq(products.categoryId, categories.id))
    .where(eq(categories.tenantId, tenantId))
    .groupBy(categories.id)
    .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
}

export type CategoryRow = Awaited<ReturnType<typeof listCategoriesWithCounts>>[number];

/** `%` and `_` typed into the search box should match literally. */
function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

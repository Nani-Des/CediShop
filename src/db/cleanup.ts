import { db } from "@/db";
import { products, tenants, tenantThemes } from "@/db/schema";
import { cloudinaryConfig, deleteUploads, listUploads } from "@/lib/cloudinary";
import { publicIdOf } from "@/lib/images";

/** Photos uploaded this recently may belong to a product someone is still writing. */
const MIN_AGE_DAYS = 7;
/** Per run. The rest goes tomorrow. */
const MAX_DELETES = 500;

/**
 * Deletes photos that no product or shop design uses any more.
 *
 * Only looks in the folders of shops in *this* database: your local and live
 * sites may share one Cloudinary account, and must not clean up each other's photos.
 */
export async function deleteUnusedPhotos(now = new Date()): Promise<{ checked: number; deleted: number }> {
  if (!cloudinaryConfig()) return { checked: 0, deleted: 0 };

  const shops = new Set((await db.select({ id: tenants.id }).from(tenants)).map((t) => t.id));
  const before = now.getTime() - MIN_AGE_DAYS * 86_400_000;
  const candidates: string[] = [];
  let checked = 0;
  let cursor: string | undefined;
  do {
    const page = await listUploads(cursor);
    for (const { publicId, createdAt } of page.uploads) {
      const [root, tenantId] = publicId.split("/");
      if (root !== "cedishop" || !shops.has(tenantId)) continue;
      checked++;
      if (createdAt.getTime() < before) candidates.push(publicId);
    }
    cursor = page.next;
  } while (cursor);

  // Read what's in use last, so a photo saved during the listing counts.
  const [items, themes] = await Promise.all([
    db.select({ images: products.images }).from(products),
    db.select({ logo: tenantThemes.logoUrl, banner: tenantThemes.bannerUrl }).from(tenantThemes),
  ]);
  const used = new Set([...items.flatMap((p) => p.images), ...themes.flatMap((t) => [t.logo, t.banner])].map((url) => url && publicIdOf(url)));
  const unused = candidates.filter((id) => !used.has(id)).slice(0, MAX_DELETES);
  await deleteUploads(unused);
  return { checked, deleted: unused.length };
}

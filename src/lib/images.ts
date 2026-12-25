/**
 * Image URL helpers, safe for both server and browser code.
 *
 * Images live on Cloudinary. Cloudinary resizes, crops and compresses on the
 * fly from instructions in the URL, so pages ask for exactly the size they
 * show and phones on mobile data never download a 4 MB camera photo.
 *   https://res.cloudinary.com/<cloud>/image/upload/<transform>/v123/cedishop/<tenant>/products/x.jpg
 */

const UPLOAD_SEGMENT = "/image/upload/";

export type ImageFit = "square" | "fit";

/**
 * A resized, auto-format (WebP/AVIF), auto-quality version of `src`.
 * `square` crops to 1:1 around the most interesting part of the photo;
 * `fit` keeps the whole image within `width`. Non-Cloudinary URLs are returned unchanged.
 */
export function imageUrl(src: string, width: number, fit: ImageFit = "square") {
  const i = src.indexOf(UPLOAD_SEGMENT);
  if (!src.startsWith("https://res.cloudinary.com/") || i === -1) return src;
  const transform = fit === "square" ? `c_fill,g_auto,ar_1:1,w_${width}` : `c_limit,w_${width}`;
  const at = i + UPLOAD_SEGMENT.length;
  return `${src.slice(0, at)}f_auto,q_auto,${transform}/${src.slice(at)}`;
}

/** `srcSet` for responsive <img>, so high-density phone screens get sharper images. */
export function imageSrcSet(src: string, widths: number[], fit: ImageFit = "square") {
  if (!src.startsWith("https://res.cloudinary.com/")) return undefined;
  return widths.map((w) => `${imageUrl(src, w, fit)} ${w}w`).join(", ");
}

/** Cloudinary folder for a shop's uploads. Every shop has its own. */
export function tenantFolder(tenantId: string, kind: UploadKind) {
  return `cedishop/${tenantId}/${kind}`;
}

/** "https://res.cloudinary.com/x/image/upload/v1/cedishop/…/a.jpg" → "cedishop/…/a", Cloudinary's name for the photo. */
export function publicIdOf(url: string) {
  const i = url.indexOf(UPLOAD_SEGMENT);
  if (i === -1) return null;
  return url.slice(i + UPLOAD_SEGMENT.length).replace(/^v\d+\//, "").replace(/\.\w+$/, "");
}

export type UploadKind = "products" | "branding";

/**
 * True only for an image uploaded by *this* shop to *our* Cloudinary account.
 * Server Actions check every image URL with this before saving, so a shop
 * can't point its products at another shop's photos or at arbitrary sites.
 */
export function isTenantImageUrl(url: string, cloudName: string, tenantId: string, kind: UploadKind) {
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`;
  if (!url.startsWith(prefix)) return false;
  const rest = url.slice(prefix.length).replace(/^v\d+\//, "");
  const folder = `${tenantFolder(tenantId, kind)}/`;
  return rest.startsWith(folder) && /^[\w\-/.]+$/.test(rest) && !rest.includes("..");
}

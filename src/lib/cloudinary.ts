import { createHash } from "node:crypto";
import { tenantFolder, type UploadKind } from "./images";

/**
 * Server-side Cloudinary config. Browsers upload straight to Cloudinary (so
 * big photos never pass through our server), but only with a signature from
 * us — and the signature pins the upload to the shop's own folder.
 */
export function cloudinaryConfig() {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

/** Image types a merchant's phone or laptop is likely to produce. */
const ALLOWED_FORMATS = "jpg,jpeg,png,webp,heic,heif,avif";

/**
 * Parameters (and signature) for one signed upload. Cloudinary rejects the
 * upload if any signed value is changed, so the browser can't pick another folder.
 */
export function signUpload(tenantId: string, kind: UploadKind) {
  const config = cloudinaryConfig();
  if (!config) return null;

  const params: Record<string, string> = {
    allowed_formats: ALLOWED_FORMATS,
    folder: tenantFolder(tenantId, kind),
    timestamp: String(Math.floor(Date.now() / 1000)),
    // Shrink huge camera photos on arrival: we never show anything wider than 1600px.
    transformation: "c_limit,w_1600,h_1600",
  };
  return {
    url: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
    fields: { ...params, api_key: config.apiKey, signature: signParams(params, config.apiSecret) },
  };
}

/** Cloudinary's scheme: sorted `key=value` pairs joined with `&`, then the secret, SHA-1. */
export function signParams(params: Record<string, string>, apiSecret: string) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

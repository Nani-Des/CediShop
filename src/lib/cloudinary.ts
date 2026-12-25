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

// ─── Clean-up (Admin API) ───────────────────────────────────────────────────

async function adminApi(method: "GET" | "DELETE", params: URLSearchParams) {
  const config = cloudinaryConfig();
  if (!config) throw new Error("Cloudinary isn't configured");
  const override = process.env.CLOUDINARY_API_BASE;
  // A local stand-in is allowed for testing; production always talks to Cloudinary.
  const base = override && process.env.NODE_ENV !== "production" ? override.replace(/\/$/, "") : "https://api.cloudinary.com";
  const res = await fetch(`${base}/v1_1/${config.cloudName}/resources/image/upload?${params}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}` },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Cloudinary error (${res.status})`);
  return res.json();
}

/** One page of everything shops have uploaded. */
export async function listUploads(cursor?: string): Promise<{ uploads: { publicId: string; createdAt: Date }[]; next?: string }> {
  const params = new URLSearchParams({ prefix: "cedishop/", max_results: "500", ...(cursor ? { next_cursor: cursor } : {}) });
  const data = (await adminApi("GET", params)) as { resources: { public_id: string; created_at: string }[]; next_cursor?: string };
  return { uploads: data.resources.map((r) => ({ publicId: r.public_id, createdAt: new Date(r.created_at) })), next: data.next_cursor };
}

export async function deleteUploads(publicIds: string[]) {
  // Cloudinary takes 100 at a time.
  for (let i = 0; i < publicIds.length; i += 100) {
    await adminApi("DELETE", new URLSearchParams(publicIds.slice(i, i + 100).map((id) => ["public_ids[]", id])));
  }
}

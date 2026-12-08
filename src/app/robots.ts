import type { MetadataRoute } from "next";

/** robots.txt for the CediShop marketing site (shops serve their own, see s/[site]/robots.txt). */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" } };
}

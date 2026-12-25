"use server";

import { reportError } from "@/lib/monitoring/report";
import { refresh, updateTag } from "next/cache";
import { checkDomain, connectDomain, disconnectDomain, type DomainCheck } from "@/db/domains";
import { siteTag, tenantTag } from "@/db/queries/storefront";
import { requireOwner } from "@/lib/auth/dal";
import type { FormState } from "@/lib/validation";
import { domainsConfigured } from "@/lib/vercel";

const PRO_ONLY = "Using your own domain is part of the Pro plan. See Plan in the menu.";
const NOT_ON = "Custom domains aren't switched on for CediShop yet.";
const UNREACHABLE = "We couldn't check the domain just now. Please try again in a minute.";

/** The shop's public address changed. "No such shop" may also have been remembered for the domain. */
function dropCachedPages(tenantId: string, domain: string) {
  updateTag(tenantTag(tenantId));
  updateTag(siteTag(domain));
}

/** Settings → Your own domain, step 1: name the domain. */
export async function connectShopDomain(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  if (shop.plan !== "pro") return { error: PRO_ONLY };
  if (!domainsConfigured()) return { error: NOT_ON };
  try {
    const { error } = await connectDomain(shop.id, String(formData.get("domain") ?? ""));
    if (error) return { fieldErrors: { domain: [error] } };
  } catch (err) {
    await reportError("domains/connect", err);
    return { error: UNREACHABLE };
  }
  refresh();
  return { ok: true };
}

/** Step 2: are the DNS records in place? */
export async function checkShopDomain(): Promise<FormState> {
  const { shop } = await requireOwner();
  if (shop.plan !== "pro") return { error: PRO_ONLY };
  if (!domainsConfigured()) return { error: NOT_ON };
  let result: DomainCheck | null;
  try {
    result = await checkDomain(shop.id);
  } catch (err) {
    await reportError("domains/check", err);
    return { error: UNREACHABLE };
  }
  if (result?.changed) dropCachedPages(shop.id, result.domain);
  refresh();
  return { ok: true, message: result?.live ? "Checked just now." : "Checked just now. Not everything is in place yet." };
}

export async function disconnectShopDomain(): Promise<FormState> {
  const { shop } = await requireOwner();
  const removed = await disconnectDomain(shop.id);
  if (removed) dropCachedPages(shop.id, removed.domain);
  refresh();
  return { ok: true };
}

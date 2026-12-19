import { parse } from "tldts";
import { ROOT_DOMAIN } from "@/lib/platform";

/** Pure rules for merchants' own domains. Server only: tldts carries the whole public suffix list. */

export type DnsRecord = {
  /** owner: proves the shop controls the domain. address/www: point it at CediShop. vercel: releases it from another Vercel account. */
  purpose: "owner" | "address" | "www" | "vercel";
  type: "TXT" | "A" | "CNAME";
  /** As registrars ask for it: relative to the registered domain ("@" is the domain itself). */
  name: string;
  value: string;
  ok: boolean;
};

export type ParsedDomain = {
  domain: string;
  /** The registered part, e.g. kofibakes.com.gh for shop.kofibakes.com.gh. */
  apex: string;
  isApex: boolean;
};

/** Accepts what people paste ("https://www.KofiBakes.com/") and returns the bare domain, or why it can't be used. */
export function parseDomain(input: string, rootDomain = ROOT_DOMAIN): ParsedDomain | { error: string } {
  const invalid = { error: "Enter a domain like kofibakes.com." };
  const text = input.trim().replace(/^https?:\/\//i, "");
  if (!text || text.length > 300 || /[\s@]/.test(text)) return invalid;

  let host: string;
  try {
    // URL lowercases and turns international names into the form browsers send.
    host = new URL(`http://${text}`).hostname.replace(/\.$/, "").replace(/^www\./, "");
  } catch {
    return invalid;
  }

  const root = rootDomain.split(":")[0];
  if (host === root || host.endsWith(`.${root}`)) {
    return { error: "That's a CediShop address. Enter a domain you bought yourself." };
  }
  const info = parse(host, { allowPrivateDomains: true });
  if (info.isIp || !info.domain) return invalid;
  // Endings like vercel.app or github.io belong to a provider, so their DNS can't be changed.
  if (info.isPrivate) return { error: "That address belongs to another website service. Enter a domain you bought yourself." };
  if (!info.isIcann) return invalid;
  return { domain: host, apex: info.domain, isApex: host === info.domain };
}

/** "_cedishop.shop.kofibakes.com" → "_cedishop.shop"; the registered domain itself → "@". */
export function relativeName(fullName: string, apex: string) {
  if (fullName === apex) return "@";
  return fullName.endsWith(`.${apex}`) ? fullName.slice(0, -apex.length - 1) : fullName;
}

export const ownerRecordName = (domain: string) => `_cedishop.${domain}`;
export const ownerRecordValue = (token: string) => `cedishop-verify=${token}`;

/** How long a connected domain may fail its checks before the shop goes back to its CediShop address. */
export const OFFLINE_AFTER_MS = 30 * 60 * 1000;

/** Next state of a live domain after a check. One bad answer isn't enough: DNS hiccups shouldn't move a shop. */
export function healthAfterCheck(healthy: boolean, failingSince: Date | null, now: Date) {
  if (healthy) return { offline: false, failingSince: null };
  const since = failingSince ?? now;
  return { offline: now.getTime() - since.getTime() >= OFFLINE_AFTER_MS, failingSince: since };
}

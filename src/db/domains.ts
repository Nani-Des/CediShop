import { reportError } from "@/lib/monitoring/report";
import { randomBytes } from "node:crypto";
import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { currentPlanSql } from "@/db/plan-sql";
import { shopDomains, tenants } from "@/db/schema";
import {
  healthAfterCheck,
  ownerRecordName,
  ownerRecordValue,
  parseDomain,
  relativeName,
  type DnsRecord,
  type ParsedDomain,
} from "@/lib/domains";
import { ensureProjectDomain, getDomainConfig, lookupTxt, removeProjectDomain, servesHttps, VercelError } from "@/lib/vercel";

/**
 * Merchants' own domains. `shop_domains` tracks the set-up; `tenants.custom_domain`
 * is only filled while the domain really works, and everything else in the app
 * (routing, links, payment return addresses) follows that one column.
 *
 * Ownership is proven with a TXT code unique to each shop. Vercel can't do this
 * for us: all shops live in one Vercel project, so without it any shop could
 * claim a domain that another merchant has already pointed at CediShop.
 */

const TAKEN = "This domain is already connected to another CediShop shop. Disconnect it there first.";

export async function getShopDomain(tenantId: string) {
  const [row] = await db.select().from(shopDomains).where(eq(shopDomains.tenantId, tenantId)).limit(1);
  return row ?? null;
}

/** DNS records for this domain, with whether each is in place. Throws if Vercel can't be reached. */
async function readDns(d: ParsedDomain, token: string, ownerOk: boolean) {
  const [main, alias] = await Promise.all([getDomainConfig(d.domain), d.isApex ? getDomainConfig(`www.${d.domain}`) : null]);
  const address = d.isApex ? main.ipv4 : main.cname;
  if (!address) throw new Error("Vercel didn't say which DNS records to use");
  const records: DnsRecord[] = [
    { purpose: "owner", type: "TXT", name: relativeName(ownerRecordName(d.domain), d.apex), value: ownerRecordValue(token), ok: ownerOk },
    { purpose: "address", type: d.isApex ? "A" : "CNAME", name: relativeName(d.domain, d.apex), value: address, ok: main.pointsHere },
  ];
  if (alias?.cname) records.push({ purpose: "www", type: "CNAME", name: "www", value: alias.cname, ok: alias.pointsHere });
  return { records, pointsHere: main.pointsHere };
}

/** Starts connecting a domain: stores it and works out the DNS records to show. */
export async function connectDomain(tenantId: string, input: string): Promise<{ error?: string }> {
  const parsed = parseDomain(input);
  if ("error" in parsed) return parsed;
  const [elsewhere] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.customDomain, parsed.domain), ne(tenants.id, tenantId)))
    .limit(1);
  if (elsewhere) return { error: TAKEN };

  const token = randomBytes(16).toString("hex");
  const { records } = await readDns(parsed, token, false);
  const added = await db
    .insert(shopDomains)
    .values({ tenantId, domain: parsed.domain, token, records })
    .onConflictDoNothing()
    .returning({ id: shopDomains.tenantId });
  return added.length ? {} : { error: "Your shop already has a domain. Disconnect it first." };
}

/** `changed`: the shop's public address just changed, so its cached pages must be dropped. */
export type DomainCheck = { domain: string; live: boolean; changed: boolean };

/**
 * Looks at DNS and Vercel and moves the domain along: puts it live when
 * everything is in place, takes it offline when a live domain has stopped
 * working. Safe to run at any time, from the dashboard and from the cron job.
 */
export async function checkDomain(tenantId: string): Promise<DomainCheck | null> {
  const row = await getShopDomain(tenantId);
  if (!row) return null;
  const parsed = parseDomain(row.domain);
  if ("error" in parsed) throw new Error(`Stored domain is invalid: ${row.domain}`);
  const wasLive = row.liveAt !== null;

  // Only needed to go live: merchants may tidy the TXT record away afterwards.
  const ownerOk = wasLive || (await lookupTxt(ownerRecordName(row.domain))).includes(ownerRecordValue(row.token));
  const { records, pointsHere } = await readDns(parsed, row.token, ownerOk);

  let verified = false;
  let addedToVercel = row.addedToVercel;
  let problem: string | null = null;
  // Nothing is added to Vercel until the shop has proven the domain is theirs.
  if (ownerOk) {
    try {
      const main = await ensureProjectDomain(row.domain);
      addedToVercel = true;
      verified = main.verified;
      const challenges = verified ? [] : [...(main.verification ?? [])];
      if (parsed.isApex) {
        // www only forwards to the main address, so trouble with it never blocks the shop.
        const alias = await ensureProjectDomain(`www.${row.domain}`, row.domain).catch(() => null);
        if (alias && !alias.verified) challenges.push(...(alias.verification ?? []));
      }
      for (const c of challenges) {
        if (c.type === "TXT") records.push({ purpose: "vercel", type: "TXT", name: relativeName(c.domain, parsed.apex), value: c.value, ok: false });
      }
    } catch (err) {
      // 403/409: Vercel refuses this domain. Anything else is a hiccup the caller reports.
      if (!(err instanceof VercelError && (err.status === 403 || err.status === 409))) throw err;
      problem = "Our hosting provider says this domain is in use on another website account. Remove it there, then check again.";
    }
  }

  const ready = ownerOk && verified && pointsHere;
  const now = new Date();
  let live: boolean;
  let failingSince: Date | null = null;
  if (wasLive) {
    const health = healthAfterCheck(ready, row.failingSince, now);
    live = !health.offline;
    if (live) failingSince = health.failingSince;
    else problem = "This domain stopped pointing to CediShop, so your shop is back on its CediShop address. Fix the records below, then check again.";
  } else {
    // Forwarding shoppers to a domain without a certificate would show them a security warning.
    live = ready && (await servesHttps(row.domain));
    if (ready && !live) problem = "Your records are correct. We're waiting for the security certificate, which usually takes a few minutes.";
  }
  const changed = live !== wasLive;

  // Matches nothing if the merchant disconnected (or started over) while we were checking.
  const sameRow = and(eq(shopDomains.tenantId, tenantId), eq(shopDomains.token, row.token));
  try {
    return await db.transaction(async (tx) => {
      const saved = await tx
        .update(shopDomains)
        .set({ records, problem, addedToVercel, failingSince, checkedAt: now, ...(changed ? { liveAt: live ? now : null } : {}) })
        .where(sameRow)
        .returning({ id: shopDomains.tenantId });
      if (!saved.length) return null;
      if (changed) await tx.update(tenants).set({ customDomain: live ? row.domain : null }).where(eq(tenants.id, tenantId));
      return { domain: row.domain, live, changed };
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    await db.update(shopDomains).set({ records, problem: TAKEN, addedToVercel, checkedAt: now }).where(sameRow);
    return { domain: row.domain, live: false, changed: false };
  }
}

/** Returns the shop to its CediShop address and frees the domain. */
export async function disconnectDomain(tenantId: string): Promise<{ domain: string } | null> {
  const row = await db.transaction(async (tx) => {
    // Same order as checkDomain (shop_domains, then tenants), so the two can't deadlock.
    const [deleted] = await tx.delete(shopDomains).where(eq(shopDomains.tenantId, tenantId)).returning();
    if (deleted) await tx.update(tenants).set({ customDomain: null }).where(eq(tenants.id, tenantId));
    return deleted;
  });
  if (!row) return null;

  if (row.addedToVercel) {
    // Another shop may have proven the same domain too; then it must stay.
    const [other] = await db
      .select({ id: shopDomains.tenantId })
      .from(shopDomains)
      .where(and(eq(shopDomains.domain, row.domain), eq(shopDomains.addedToVercel, true)))
      .limit(1);
    // Left behind on Vercel it does no harm: the domain no longer opens any shop.
    if (!other) await removeProjectDomain(row.domain).catch((err) => reportError("domains/remove", err));
  }
  return { domain: row.domain };
}

/**
 * Pro has ended: the shop goes back to its CediShop address. The set-up is kept,
 * so renewing brings the domain back. Returns the domain if it was live.
 */
export async function pauseDomain(tenantId: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(shopDomains)
      .set({ liveAt: null, failingSince: null, problem: null })
      .where(and(eq(shopDomains.tenantId, tenantId), isNotNull(shopDomains.liveAt)))
      .returning({ domain: shopDomains.domain });
    if (row) await tx.update(tenants).set({ customDomain: null }).where(eq(tenants.id, tenantId));
    return row?.domain ?? null;
  });
}

/** Domains to re-check, least recently checked first (cron job). */
export async function listDomainsToCheck(limit = 100) {
  return db
    .select({ tenantId: shopDomains.tenantId, domain: shopDomains.domain })
    .from(shopDomains)
    .innerJoin(tenants, eq(tenants.id, shopDomains.tenantId))
    .where(sql`(${currentPlanSql}) = 'pro'`)
    .orderBy(asc(shopDomains.checkedAt))
    .limit(limit);
}

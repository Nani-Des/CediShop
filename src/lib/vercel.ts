/**
 * Vercel's domain API (https://vercel.com/docs/rest-api), server only.
 * Without VERCEL_API_TOKEN and VERCEL_PROJECT_ID, Settings says domains aren't switched on.
 */

const LIVE_API = "https://api.vercel.com";

/** A local stand-in for testing; production always talks to the real services. */
function testBase() {
  const override = process.env.VERCEL_API_BASE;
  return override && process.env.NODE_ENV !== "production" ? override.replace(/\/$/, "") : null;
}

export function domainsConfigured() {
  return Boolean(process.env.VERCEL_API_TOKEN && process.env.VERCEL_PROJECT_ID);
}

export class VercelError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
  const query = new URLSearchParams(init.query);
  if (process.env.VERCEL_TEAM_ID) query.set("teamId", process.env.VERCEL_TEAM_ID);
  const res = await fetch(`${testBase() ?? LIVE_API}${path}?${query}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${process.env.VERCEL_API_TOKEN}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new VercelError(json?.error?.message ?? `Vercel answered ${res.status}`, res.status, json?.error?.code);
  return json as T;
}

const projectDomains = (version: string) => `/${version}/projects/${encodeURIComponent(process.env.VERCEL_PROJECT_ID ?? "")}/domains`;

export type ProjectDomain = {
  name: string;
  /** False while the domain is still claimed by another Vercel account; `verification` says how to release it. */
  verified: boolean;
  verification?: { type: string; domain: string; value: string; reason: string }[];
};

async function getProjectDomain(domain: string): Promise<ProjectDomain | null> {
  try {
    return await call<ProjectDomain>(`${projectDomains("v9")}/${encodeURIComponent(domain)}`);
  } catch (err) {
    if (err instanceof VercelError && err.status === 404) return null;
    throw err;
  }
}

/** Adds the domain to the project if needed, and asks Vercel to verify it if it isn't yet. Safe to repeat. */
export async function ensureProjectDomain(domain: string, redirectTo?: string): Promise<ProjectDomain> {
  const found =
    (await getProjectDomain(domain)) ??
    (await call<ProjectDomain>(projectDomains("v10"), {
      method: "POST",
      body: { name: domain, ...(redirectTo ? { redirect: redirectTo, redirectStatusCode: 308 } : {}) },
    }));
  if (found.verified) return found;
  try {
    const checked = await call<ProjectDomain>(`${projectDomains("v9")}/${encodeURIComponent(domain)}/verify`, { method: "POST" });
    return { ...found, ...checked };
  } catch (err) {
    // 400 = the TXT record isn't there yet.
    if (err instanceof VercelError && err.status === 400) return found;
    throw err;
  }
}

/** Also removes the www address that forwards to it. */
export async function removeProjectDomain(domain: string) {
  try {
    await call(`${projectDomains("v9")}/${encodeURIComponent(domain)}`, { method: "DELETE", body: { removeRedirects: true } });
  } catch (err) {
    if (!(err instanceof VercelError && err.status === 404)) throw err;
  }
}

/** Whether DNS points at us, and the record values this project wants. Works before the domain is added. */
export async function getDomainConfig(domain: string) {
  const c = await call<{
    misconfigured: boolean;
    recommendedIPv4?: { rank: number; value: string[] }[];
    recommendedCNAME?: { rank: number; value: string }[];
  }>(`/v6/domains/${encodeURIComponent(domain)}/config`, { query: { projectIdOrName: process.env.VERCEL_PROJECT_ID ?? "" } });
  const best = <T extends { rank: number }>(list?: T[]) => [...(list ?? [])].sort((a, b) => a.rank - b.rank).at(0);
  return {
    pointsHere: !c.misconfigured,
    ipv4: best(c.recommendedIPv4)?.value[0] ?? null,
    cname: best(c.recommendedCNAME)?.value.replace(/\.$/, "") ?? null,
  };
}

/** TXT values at `name`, over DNS-over-HTTPS so a stale local resolver can't hide a new record. */
export async function lookupTxt(name: string): Promise<string[]> {
  const base = testBase() ? `${testBase()}/dns` : "https://dns.google/resolve";
  const res = await fetch(`${base}?${new URLSearchParams({ name, type: "TXT" })}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`DNS lookup answered ${res.status}`);
  const json = (await res.json()) as { Answer?: { type: number; data: string }[] };
  // Long TXT values arrive as several quoted chunks: "abc" "def".
  return (json.Answer ?? []).filter((a) => a.type === 16).map((a) => a.data.replace(/"\s+"/g, "").replace(/^"|"$/g, ""));
}

/** True once https:// works on the domain, i.e. its certificate has been issued. */
export async function servesHttps(domain: string) {
  const url = testBase() ? `${testBase()}/probe/${domain}` : `https://${domain}/favicon.ico`;
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

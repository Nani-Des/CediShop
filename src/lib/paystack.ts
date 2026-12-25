import { createHmac, timingSafeEqual } from "node:crypto";
import { cacheLife } from "next/cache";
import type { PayoutType } from "./payments";

/*
 * Thin client for the Paystack REST API (server only — uses the secret key).
 * https://paystack.com/docs/api/
 */

const LIVE_API = "https://api.paystack.co";

function apiBase() {
  // A local stand-in API is allowed for testing; production always talks to Paystack.
  const override = process.env.PAYSTACK_API_BASE;
  if (override && process.env.NODE_ENV !== "production") return override.replace(/\/$/, "");
  return LIVE_API;
}

/** Online payments need PAYSTACK_SECRET_KEY. Without it, shops can only take pay-on-pickup/delivery orders. */
export function paystackConfigured() {
  return Boolean(process.env.PAYSTACK_SECRET_KEY);
}

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new PaystackError("Online payments aren't set up on this server yet.");
  let res: Response;
  try {
    res = await fetch(apiBase() + path, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new PaystackError("Couldn't reach Paystack. Please try again in a moment.");
  }
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !json?.status) {
    throw new PaystackError(json?.message ?? `Paystack error (${res.status})`, res.status);
  }
  return json.data as T;
}

// ─── Banks & Mobile Money providers ─────────────────────────────────────────

export type PayoutProvider = { code: string; name: string };

/** Ghana banks ("bank") or Mobile Money networks ("mobile_money") Paystack can pay out to. */
export async function listPayoutProviders(type: PayoutType): Promise<PayoutProvider[]> {
  "use cache";
  cacheLife("days");
  const paystackType = type === "bank" ? "ghipss" : "mobile_money";
  const rows = await call<{ name: string; code: string; active?: boolean }[]>(`/bank?currency=GHS&type=${paystackType}&perPage=100`);
  return rows.filter((b) => b.active !== false).map((b) => ({ code: b.code, name: b.name }));
}

// ─── Subaccounts (one per shop) ─────────────────────────────────────────────

type SubaccountInput = {
  businessName: string;
  bankCode: string;
  accountNumber: string;
  /** Default commission %; each transaction also sets its exact charge. */
  percentageCharge: number;
  contactPhone?: string | null;
  contactEmail?: string | null;
};

type Subaccount = { subaccount_code: string; account_name?: string | null; settlement_bank?: string };

function subaccountBody(input: SubaccountInput) {
  return {
    business_name: input.businessName,
    settlement_bank: input.bankCode,
    account_number: input.accountNumber,
    percentage_charge: input.percentageCharge,
    ...(input.contactPhone ? { primary_contact_phone: input.contactPhone } : {}),
    ...(input.contactEmail ? { primary_contact_email: input.contactEmail } : {}),
  };
}

export function createSubaccount(input: SubaccountInput) {
  return call<Subaccount>("/subaccount", { method: "POST", body: subaccountBody(input) });
}

export function updateSubaccount(code: string, input: SubaccountInput) {
  return call<Subaccount>(`/subaccount/${encodeURIComponent(code)}`, { method: "PUT", body: subaccountBody(input) });
}

// ─── Transactions ───────────────────────────────────────────────────────────

export function initializeTransaction(input: {
  email: string;
  amountMinor: number;
  reference: string;
  callbackUrl: string;
  subaccount: string;
  /** CediShop's commission in pesewas (overrides the subaccount's default %). */
  platformFeeMinor: number;
  metadata: Record<string, unknown>;
}) {
  return call<{ authorization_url: string; reference: string }>("/transaction/initialize", {
    method: "POST",
    body: {
      email: input.email,
      amount: input.amountMinor,
      currency: "GHS",
      reference: input.reference,
      callback_url: input.callbackUrl,
      subaccount: input.subaccount,
      transaction_charge: input.platformFeeMinor,
      // The shop's share pays Paystack's fee, so CediShop's commission arrives in full.
      bearer: "subaccount",
      channels: ["mobile_money", "card"],
      metadata: input.metadata,
    },
  });
}

/** A payment to CediShop itself (a plan), not split with any shop. */
export function initializePlatformCharge(input: {
  email: string;
  amountMinor: number;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
}) {
  return call<{ authorization_url: string }>("/transaction/initialize", {
    method: "POST",
    body: {
      email: input.email,
      amount: input.amountMinor,
      currency: "GHS",
      reference: input.reference,
      callback_url: input.callbackUrl,
      channels: ["mobile_money", "card"],
      metadata: input.metadata,
    },
  });
}

export type VerifiedTransaction = {
  status: string; // "success" | "failed" | "abandoned" | "ongoing" | "pending" | "reversed" …
  reference: string;
  amount: number;
  currency: string;
  subaccount?: { subaccount_code?: string } | null;
};

export function verifyTransaction(reference: string) {
  return call<VerifiedTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

/**
 * Refunds a successful payment: all of it, or `amountMinor`. Paystack finishes
 * it later and says how it went by webhook (refund.processed / refund.failed).
 */
export function createRefund(reference: string, opts: { amountMinor?: number; note?: string | null } = {}) {
  const note = opts.note?.slice(0, 200);
  return call<{ id?: string | number | null; status?: string; amount?: number | string }>("/refund", {
    method: "POST",
    body: {
      transaction: reference,
      ...(opts.amountMinor ? { amount: opts.amountMinor } : {}),
      ...(note ? { merchant_note: note, customer_note: note } : {}),
    },
  });
}

// ─── Webhooks ───────────────────────────────────────────────────────────────

/** Paystack signs each webhook body with HMAC-SHA512 of the secret key (x-paystack-signature). */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret = process.env.PAYSTACK_SECRET_KEY) {
  if (!secret || !signature) return false;
  const expected = Buffer.from(createHmac("sha512", secret).update(rawBody).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

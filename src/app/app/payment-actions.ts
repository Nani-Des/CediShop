"use server";

import { eq } from "drizzle-orm";
import { updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { tenantTag } from "@/db/queries/storefront";
import { overLimit, TOO_MANY } from "@/db/rate-limit";
import { tenants } from "@/db/schema";
import { requireOwner } from "@/lib/auth/dal";
import { commissionPercent, DEFAULT_PAYMENT_OPTIONS, type PayoutAccount } from "@/lib/payments";
import { createSubaccount, listPayoutProviders, PaystackError, updateSubaccount } from "@/lib/paystack";
import { formValues, paymentOptionsSchema, payoutSchema, type FormState } from "@/lib/validation";

const fieldErrors = (error: z.ZodError) => z.flattenError(error).fieldErrors as FormState["fieldErrors"];

/**
 * The saved account is returned to the form: the page's re-render after an
 * action reuses this request's cached shop data, so it can't show the change.
 */
export type PayoutState = FormState & { payout?: PayoutAccount; connected?: boolean };

/**
 * Settings → Payments → payout account. Creates the shop's Paystack
 * subaccount (or updates it), so online payments are split automatically:
 * CediShop's commission to us, the rest straight to the merchant.
 */
export async function savePayout(_prev: PayoutState, formData: FormData): Promise<PayoutState> {
  const { shop } = await requireOwner();
  // Never echo the account number back into the page.
  const values = formValues(formData, ["accountNumber"]);
  const parsed = payoutSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { type, bankCode, accountNumber } = parsed.data;

  // Paystack answers with the account holder's name: not a tool for looking people up.
  if (await overLimit("payoutShop", shop.id)) return { error: TOO_MANY, values };

  let account: PayoutAccount;
  let code: string;
  try {
    const provider = (await listPayoutProviders(type)).find((p) => p.code === bankCode);
    if (!provider) return { fieldErrors: { bankCode: ["Choose your network or bank from the list"] }, values };

    const input = {
      businessName: shop.name,
      bankCode,
      accountNumber,
      percentageCharge: commissionPercent(shop.plan),
      contactPhone: shop.contactPhone,
      contactEmail: shop.contactEmail,
    };
    // Paystack checks the account exists and returns the registered name.
    const sub = shop.paystackSubaccountCode ? await updateSubaccount(shop.paystackSubaccountCode, input) : await createSubaccount(input);
    code = sub.subaccount_code ?? shop.paystackSubaccountCode;
    account = { type, bankCode, bankName: provider.name, accountLast4: accountNumber.slice(-4), accountName: sub.account_name ?? null };
  } catch (err) {
    if (err instanceof PaystackError) return { error: `Paystack couldn't save this account: ${err.message}`, values };
    throw err;
  }

  const firstTime = !shop.paystackSubaccountCode;
  const payments = shop.payments ?? DEFAULT_PAYMENT_OPTIONS;
  await db
    .update(tenants)
    .set({
      paystackSubaccountCode: code,
      payout: account,
      // Switch online payment on the first time an account is added.
      ...(firstTime ? { payments: { ...payments, online: true } } : {}),
    })
    .where(eq(tenants.id, shop.id));
  updateTag(tenantTag(shop.id));
  return {
    ok: true,
    message: firstTime
      ? `Done! Online payments go to ${account.bankName} ••••${account.accountLast4}. Customers can now pay at checkout.`
      : `Saved. Payouts now go to ${account.bankName} ••••${account.accountLast4}.`,
    values,
    payout: account,
    connected: firstTime,
  };
}

/** Settings → Payments → what checkout offers. */
export async function updatePaymentOptions(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const values = formValues(formData);
  const parsed = paymentOptionsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  if (parsed.data.online && !shop.paystackSubaccountCode) {
    return { fieldErrors: { online: ["Add a payout account first"] }, values };
  }
  await db.update(tenants).set({ payments: parsed.data }).where(eq(tenants.id, shop.id));
  updateTag(tenantTag(shop.id));
  return { ok: true, message: "Saved — checkout shows these options now.", values };
}

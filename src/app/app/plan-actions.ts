"use server";

import { redirect } from "next/navigation";
import { PaystackError, startPlanPayment } from "@/db/plans";
import { requireOwner } from "@/lib/auth/dal";
import { paystackConfigured } from "@/lib/paystack";
import { isPlanPeriod } from "@/lib/plans";
import type { FormState } from "@/lib/validation";

/** Plan page → "Pay": opens Paystack's payment page for a month or year of Pro. */
export async function buyPro(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop, user } = await requireOwner();
  const period = formData.get("period");
  if (!isPlanPeriod(period)) return { error: "Choose one month or one year." };
  if (!paystackConfigured()) return { error: "Paying for Pro isn't switched on yet. Please check back soon." };
  if (shop.status === "suspended") return { error: "Your shop is suspended. Please contact CediShop first." };
  if (shop.storedPlan === "pro" && !shop.planEndsAt) return { error: "Your shop already has Pro with no end date." };

  let url: string;
  try {
    url = await startPlanPayment(shop.id, user, period);
  } catch (err) {
    if (err instanceof PaystackError) return { error: err.message };
    throw err;
  }
  redirect(url);
}

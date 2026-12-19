"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { createDiscount, deleteDiscount, setDiscountActive } from "@/db/discounts";
import { requireOwner } from "@/lib/auth/dal";
import { dateKey } from "@/lib/booking";
import { discountSchema, formValues, type FormState } from "@/lib/validation";

export async function addDiscount(_prev: FormState, formData: FormData): Promise<FormState> {
  const { shop } = await requireOwner();
  const values = formValues(formData);
  const parsed = discountSchema(dateKey(new Date())).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors as FormState["fieldErrors"], values };
  if (!(await createDiscount(shop.id, parsed.data))) return { fieldErrors: { code: ["You already have this code"] }, values };
  refresh();
  return { ok: true, message: `${parsed.data.code} is ready to use.` };
}

export async function toggleDiscount(formData: FormData) {
  const { shop } = await requireOwner();
  const id = z.uuid().safeParse(formData.get("id"));
  if (id.success) await setDiscountActive(shop.id, id.data, formData.get("active") === "true");
  refresh();
}

export async function removeDiscount(formData: FormData) {
  const { shop } = await requireOwner();
  const id = z.uuid().safeParse(formData.get("id"));
  if (id.success) await deleteDiscount(shop.id, id.data);
  refresh();
}

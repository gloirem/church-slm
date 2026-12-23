"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { cleanReference, CURRENCIES, isOperator, isReference, MAIN_INCOME, parseAmount } from "./model";

/** Finance enters or changes the church's number for one operator. The other finance managers are told by the database. */
export async function saveMobileNumber(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  if (!UUID_SCHEMA.safeParse(form.branch_id ?? "").success) errors.branch_id = "required";
  if (!isOperator(form.provider)) errors.provider = "required";
  if ((form.phone ?? "").replace(/\D/g, "").length < 9) errors.phone = "phoneInvalid";
  if ((form.holder ?? "").trim().length < 2) errors.holder = "required";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_mobile_save", { p_branch: form.branch_id, p_provider: form.provider, p_phone: form.phone, p_holder: form.holder.trim().slice(0, 80), p_active: form.is_active === "on" });
  if (error) return error.code === "23514" ? fail("invalid", { phone: "phoneInvalid" }) : failure(error);
  refresh();
  return { ok: true, id: data };
}

/** The giver notes a gift already sent by phone. It waits for the finance team. */
export async function declareGift(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const amount = parseAmount(form.amount ?? "");
  const reference = cleanReference(form.reference ?? "");
  const errors: Record<string, string> = {};
  if (!isOperator(form.provider)) errors.provider = "required";
  if (amount === null || amount <= 0) errors.amount = "amountInvalid";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!(MAIN_INCOME as readonly string[]).includes(form.category ?? "")) errors.category = "required";
  if (!isReference(reference)) errors.reference = reference ? "referenceInvalid" : "required";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.sent_on ?? "")) errors.sent_on = "dateInvalid";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("gift_declare", {
    p_organization_id: context.organizationId,
    p_provider: form.provider,
    p_amount: Math.round(amount * 100) / 100,
    p_currency: form.currency,
    p_category: form.category,
    p_reference: reference,
    p_sent_on: form.sent_on,
  });
  if (error) return error.code === "23505" ? fail("invalid", { reference: "referenceUsed" }) : failure(error);
  refresh();
  return { ok: true, id: data };
}

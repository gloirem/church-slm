"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { ACCOUNT_KINDS, CURRENCIES, isRubric, parseAmount } from "./model";

const validId = (value: string | undefined): value is string => UUID_SCHEMA.safeParse(value ?? "").success;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);
/** An amount that may be left empty: empty is zero, anything unreadable is null. */
const optionalAmount = (value: string | undefined) => (/^\s*(0+([.,]0+)?)?\s*$/.test(value ?? "") ? 0 : parseAmount(value));

/** Corrects a refused request and sends it round its circuit again. Earlier signatures no longer count. */
export async function resubmitRequest(requestId: string, rubric: string, formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  const form = readForm(formData);
  const amount = parseAmount(form.amount);
  const justification = text(form.justification, 600);
  const errors: Record<string, string> = {};
  if (amount === null) errors.amount = "amountInvalid";
  if (justification.length < (rubric === "autres" ? 30 : 15)) errors.justification = "tooShort";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_resubmit_request", { p_request: requestId, p_amount: amount, p_beneficiary: text(form.beneficiary, 160) || null, p_justification: justification });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: requestId };
}

/** Adds the photo of a quote, an invoice or a receipt to a request. The phone shrinks it first. */
export async function attachRequestFile(requestId: string, name: string, data: string): Promise<ActionResult> {
  if (!validId(requestId) || typeof data !== "string" || !data.startsWith("data:image/jpeg;base64,")) return fail("invalid");
  if (data.length > 700_000) return fail("invalid", { file: "fileTooLarge" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: id, error } = await context.supabase.rpc("fin_attach_file", { p_request: requestId, p_name: text(name, 80), p_data: data });
  if (error) return failure(error);
  refresh();
  return { ok: true, id };
}

/** The picture itself, asked for only when somebody opens it. */
export async function readRequestFile(fileId: string): Promise<string | null> {
  if (!validId(fileId)) return null;
  const context = await staffContext();
  if (!context.ok) return null;
  const { data } = await context.supabase.from("fin_request_files").select("data").eq("id", fileId).maybeSingle();
  return data?.data ?? null;
}

/** Opens a cash box, with what it already holds. */
export async function createAccount(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const usd = optionalAmount(form.usd);
  const cdf = optionalAmount(form.cdf);
  const errors: Record<string, string> = {};
  if (!text(form.name, 120)) errors.name = "required";
  if (!validId(form.branch_id)) errors.branch_id = "required";
  if (!(ACCOUNT_KINDS as readonly string[]).includes(form.kind ?? "")) errors.kind = "required";
  if (usd === null) errors.usd = "amountInvalid";
  if (cdf === null) errors.cdf = "amountInvalid";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_create_account", {
    p_branch: form.branch_id!,
    p_name: text(form.name, 120),
    p_description: text(form.description, 300) || null,
    p_kind: form.kind!,
    p_usd: usd,
    p_cdf: cdf,
  });
  if (error) return error.code === "23505" ? fail("duplicate") : failure(error);
  refresh();
  return { ok: true, id: data };
}

/** Changes the name or the use of a cash box. Its movements do not change. */
export async function renameAccount(accountId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(accountId)) return fail("invalid");
  const form = readForm(formData);
  if (!text(form.name, 120)) return fail("invalid", { name: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("fin_accounts").update({ name: text(form.name, 120), description: text(form.description, 300) || null }).eq("id", accountId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** The rate from a date on. The same date again replaces it. */
export async function saveRate(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const rate = parseAmount(form.cdf_per_usd);
  const errors: Record<string, string> = {};
  if (!DATE.test(form.effective_on ?? "")) errors.effective_on = "dateInvalid";
  if (rate === null || rate >= 1_000_000) errors.cdf_per_usd = "amountInvalid";
  if (Object.keys(errors).length > 0 || rate === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("fin_exchange_rates")
    .upsert({ organization_id: context.organizationId, effective_on: form.effective_on!, cdf_per_usd: rate }, { onConflict: "organization_id,effective_on" })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function removeRate(rateId: string): Promise<ActionResult> {
  if (!validId(rateId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_remove_rate", { p_rate: rateId });
  if (error) return failure(error);
  refresh();
  return { ok: true };
}

/** Adds one payment to a supplier's schedule, or corrects one that finance has not received yet. */
export async function saveSupplierPayment(paymentId: string | null, formData: FormData): Promise<ActionResult> {
  if (paymentId !== null && !validId(paymentId)) return fail("invalid");
  const form = readForm(formData);
  const amount = parseAmount(form.amount);
  const errors: Record<string, string> = {};
  if (paymentId === null && !validId(form.branch_id)) errors.branch_id = "required";
  if (text(form.purchase, 120).length < 2) errors.purchase = "required";
  if (text(form.supplier, 120).length < 2) errors.supplier = "required";
  if (text(form.label, 80).length < 2) errors.label = "required";
  if (!DATE.test(form.due_on ?? "")) errors.due_on = "dateInvalid";
  if (amount === null) errors.amount = "amountInvalid";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!isRubric(form.rubric)) errors.rubric = "required";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_supplier_save", {
    p_payment: paymentId,
    p_branch: form.branch_id || null,
    p_purchase: text(form.purchase, 120),
    p_supplier: text(form.supplier, 120),
    p_label: text(form.label, 80),
    p_due_on: form.due_on!,
    p_amount: amount,
    p_currency: form.currency!,
    p_rubric: form.rubric!,
  });
  if (error) return error.code === "23505" ? fail("duplicate") : failure(error);
  refresh();
  return { ok: true, id: data };
}

/** Logistics validates a payment: the request enters the usual approval circuit. */
export async function sendSupplierPayment(paymentId: string, formData: FormData): Promise<ActionResult> {
  const account = readForm(formData).account_id;
  if (!validId(paymentId)) return fail("invalid");
  if (!validId(account)) return fail("invalid", { account_id: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_supplier_send", { p_payment: paymentId, p_account: account });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: paymentId };
}

/** Sets a payment aside with its reason, or brings it back when `back` is true. */
export async function setSupplierPaymentAside(paymentId: string, back: boolean, formData: FormData): Promise<ActionResult> {
  if (!validId(paymentId)) return fail("invalid");
  const reason = text(readForm(formData).reason, 300);
  if (!back && !reason) return fail("invalid", { reason: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_supplier_set_aside", { p_payment: paymentId, p_reason: back ? null : reason });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: paymentId };
}

"use server";

import { refresh } from "next/cache";
import type { Json } from "@/services/supabase/types";
import type { ActionResult } from "@/modules/cms/actions";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { CURRENCIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, extractFinanceState, isRubric } from "./model";

const validId = (value: string) => UUID_SCHEMA.safeParse(value).success;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Records income or an expense. It waits for validation by another person. */
export async function recordEntry(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const direction = form.direction === "out" ? "out" : "in";
  const amount = Number((form.amount ?? "").replace(/\s/g, "").replace(",", "."));
  const categories: readonly string[] = direction === "in" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const errors: Record<string, string> = {};
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!DATE.test(form.entry_date ?? "")) errors.entry_date = "dateInvalid";
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e11) errors.amount = "invalid";
  if (!categories.includes(form.category ?? "")) errors.category = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if ((form.note ?? "").length > 600) errors.note = "tooLong";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("fin_entries")
    .insert({
      organization_id: context.organizationId,
      account_id: form.account_id,
      entry_date: form.entry_date,
      direction,
      currency: form.currency,
      amount: Math.round(amount * 100) / 100,
      category: form.category,
      rubric: direction === "out" && isRubric(form.rubric) ? form.rubric : null,
      note: (form.note ?? "").trim() || null,
    })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** Validates or rejects an entry recorded by someone else. */
export async function decideEntry(entryId: string, decision: "validated" | "rejected", formData: FormData): Promise<ActionResult> {
  if (!validId(entryId)) return fail("invalid");
  const reason = (readForm(formData).reason ?? "").trim().slice(0, 300);
  if (decision === "rejected" && !reason) return fail("invalid", { reason: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("fin_entries")
    .update({ status: decision, reject_reason: decision === "rejected" ? reason : null })
    .eq("id", entryId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export type ImportResult = { ok: true; added: Record<string, number> } | { ok: false; error: "notFinanceFile" | "notAllowed" | "failed" | "notConnected" | "signedOut" };

/** Brings in the books kept in the earlier finance tool. Safe to run again: records already present are skipped. */
export async function importBooks(text: string): Promise<ImportResult> {
  if (typeof text !== "string" || text.length > 5_500_000) return { ok: false, error: "notFinanceFile" };
  const state = extractFinanceState(text);
  if (!state) return { ok: false, error: "notFinanceFile" };
  const context = await staffContext();
  if (!context.ok) return { ok: false, error: context.result.error === "notConnected" ? "notConnected" : context.result.error === "signedOut" ? "signedOut" : "notAllowed" };
  const { data, error } = await context.supabase.rpc("fin_import", { p_organization_id: context.organizationId, p_state: state as Json });
  if (error) {
    console.error("[finance] import", error.code, error.message);
    return { ok: false, error: error.code === "42501" ? "notAllowed" : error.code === "22023" ? "notFinanceFile" : "failed" };
  }
  refresh();
  return { ok: true, added: (data ?? {}) as Record<string, number> };
}

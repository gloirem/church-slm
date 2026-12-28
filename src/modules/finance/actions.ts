"use server";

import { refresh } from "next/cache";
import type { Json } from "@/services/supabase/types";
import type { ActionResult } from "@/modules/cms/actions";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { readBills } from "./book";
import { BUDGET_EXPENSE, BUDGET_INCOME, CURRENCIES, readPayment, EXPENSE_CATEGORIES, EXPENSE_KINDS, INCOME_CATEGORIES, OCCASIONS, extractFinanceState, isFrequency, isRubric, parseAmount } from "./model";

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
  const payment = readPayment(form);
  if (!payment.ok) Object.assign(errors, payment.errors);
  if (Object.keys(errors).length > 0 || !payment.ok) return fail("invalid", errors);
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
      note: [text(form.witness, 120) ? `Témoin : ${text(form.witness, 120)}` : null, (form.note ?? "").trim()].filter(Boolean).join(" · ").slice(0, 600) || null,
      bills: readBills(form.bills, form.currency ?? "USD"),
      ...payment.value,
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
  const { data: entry } = await context.supabase.from("fin_entries").select("id, transfer_group").eq("id", entryId).maybeSingle();
  if (!entry) return fail("notAllowed");
  // The two sides of a transfer or an exchange are decided together.
  const change = context.supabase.from("fin_entries").update({ status: decision, reject_reason: decision === "rejected" ? reason : null });
  const scoped = entry.transfer_group ? change.eq("transfer_group", entry.transfer_group) : change.eq("id", entryId);
  const { data, error } = await scoped.eq("status", "pending").select("id");
  if (error) return refusal(error);
  refresh();
  return data && data.length > 0 ? { ok: true, id: entryId } : fail("notAllowed");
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

/** Database refusals of the finance functions, in the forms' own words. */
function refusal(error: { code?: string; message?: string }): ActionResult {
  if (error.code === "P0001" && (error.message ?? "").includes("insufficient balance")) return fail("insufficient");
  if (error.code === "P0001" && (error.message ?? "").includes("month closed")) return fail("monthClosed");
  if (error.code === "P0002") return fail("pendingEntries");
  if (error.code === "P0003") return fail("invalid", { note: "gapReason" });
  if (error.code === "23505" && (error.message ?? "").includes("payment_reference")) return fail("duplicateReference");
  return failure(error);
}
const text = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);

/** An income sheet: what was received at a service or outside one, by category, in dollars and in francs. */
export async function recordCollection(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const occasion = form.occasion ?? "";
  const witness = text(form.witness, 120);
  const handedBy = text(form.handed_by, 160);
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!DATE.test(form.received_on ?? "")) errors.received_on = "dateInvalid";
  if (!(OCCASIONS as readonly string[]).includes(occasion)) errors.occasion = "required";
  const outside = occasion === "Hors culte" || occasion === "Autre";
  if (!outside && !witness) errors.witness = "witnessRequired";
  if (outside && !witness && !handedBy) errors.handed_by = "required";
  const attendance = (form.attendance ?? "").replace(/\s/g, "");
  if (attendance !== "" && !/^\d{1,6}$/.test(attendance)) errors.attendance = "numberInvalid";
  const lines: { category: string; currency: string; amount: number }[] = [];
  INCOME_CATEGORIES.forEach((category, index) => {
    for (const currency of CURRENCIES) {
      const raw = (form[`${currency.toLowerCase()}_${index}`] ?? "").trim();
      if (!raw) continue;
      const amount = parseAmount(raw);
      if (amount === null) errors[`${currency.toLowerCase()}_${index}`] = "amountInvalid";
      else lines.push({ category, currency, amount: currency === "CDF" ? Math.round(amount) : amount });
    }
  });
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  if (lines.length === 0) return fail("invalid", { usd_0: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_record_collection", {
    p_account: form.account_id,
    p_received_on: form.received_on,
    p_occasion: occasion,
    p_witness: witness || null,
    p_handed_by: handedBy || null,
    p_lines: lines as unknown as Json,
    p_attendance: attendance === "" ? null : Number(attendance),
    p_remark: text(form.remark, 300) || null,
  });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: data ?? undefined };
}

/** Moves money between two accounts, or changes dollars into francs and back. Effective once validated. */
export async function recordTransfer(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const amount = parseAmount(form.amount);
  const exchange = form.from_currency !== form.to_currency;
  const rate = parseAmount(form.rate);
  if (!validId(form.from_account ?? "")) errors.from_account = "required";
  if (!validId(form.to_account ?? "")) errors.to_account = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.from_currency ?? "")) errors.from_currency = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.to_currency ?? "")) errors.to_currency = "required";
  if (!DATE.test(form.entry_date ?? "")) errors.entry_date = "dateInvalid";
  if (amount === null) errors.amount = "amountInvalid";
  if (exchange && rate === null) errors.rate = "amountInvalid";
  if (!exchange && form.from_account === form.to_account) errors.to_account = "sameAccount";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_transfer", {
    p_from: form.from_account,
    p_to: form.to_account,
    p_on: form.entry_date,
    p_from_currency: form.from_currency,
    p_amount: amount,
    p_to_currency: form.to_currency,
    p_rate: exchange ? rate : null,
    p_note: text(form.note, 200) || null,
  });
  if (error) return refusal(error);
  refresh();
  return { ok: true };
}

/** A one-off disbursement request. It then follows the approval circuit its amount calls for. */
export async function submitRequest(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const amount = parseAmount(form.amount);
  const justification = text(form.justification, 600);
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!isRubric(form.rubric)) errors.rubric = "required";
  if (!text(form.subject, 160)) errors.subject = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (amount === null) errors.amount = "amountInvalid";
  if (form.due_on && !DATE.test(form.due_on)) errors.due_on = "dateInvalid";
  if (justification.length < (form.rubric === "autres" ? 30 : 15)) errors.justification = "tooShort";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_submit_request", {
    p_account: form.account_id,
    p_rubric: form.rubric,
    p_subject: text(form.subject, 160),
    p_beneficiary: text(form.beneficiary, 160) || null,
    p_currency: form.currency,
    p_amount: amount,
    p_due_on: form.due_on || null,
    p_justification: justification,
    p_activity: validId(form.activity_id ?? "") ? form.activity_id : null,
  });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: data ?? undefined };
}

/** One signature of the circuit, or a rejection with its reason. */
export async function signRequest(requestId: string, decision: "approved" | "rejected", formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  const note = text(readForm(formData).note, 300);
  if (decision === "rejected" && !note) return fail("invalid", { note: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_sign_request", { p_request: requestId, p_decision: decision, p_note: note || null });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: requestId };
}

/** Pays an authorized request out of its account: the expense enters the journal, already validated by the circuit. */
export async function payRequest(requestId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  const paidOn = readForm(formData).paid_on ?? "";
  if (!DATE.test(paidOn)) return fail("invalid", { paid_on: "dateInvalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_pay_request", { p_request: requestId, p_on: paidOn });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: requestId };
}

/** The amounts that decide how many signatures a request needs. */
export async function saveThresholds(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const values = { usd_low: parseAmount(form.usd_low), usd_high: parseAmount(form.usd_high), cdf_low: parseAmount(form.cdf_low), cdf_high: parseAmount(form.cdf_high) };
  const errors: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) if (value === null) errors[key] = "amountInvalid";
  if (values.usd_low !== null && values.usd_high !== null && values.usd_high <= values.usd_low) errors.usd_high = "amountInvalid";
  if (values.cdf_low !== null && values.cdf_high !== null && values.cdf_high <= values.cdf_low) errors.cdf_high = "amountInvalid";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("fin_settings")
    .upsert({ organization_id: context.organizationId, usd_low: values.usd_low!, usd_high: values.usd_high!, cdf_low: values.cdf_low!, cdf_high: values.cdf_high! }, { onConflict: "organization_id" })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** Adds a scheduled cost, or changes one. Its request opens by itself two days before each due date. */
export async function saveRecurringItem(itemId: string | null, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const amount = parseAmount(form.amount);
  if (itemId !== null && !validId(itemId)) return fail("invalid");
  if (!text(form.label, 160)) errors.label = "required";
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!isRubric(form.rubric)) errors.rubric = "required";
  if (!(EXPENSE_KINDS as readonly string[]).includes(form.expense_kind ?? "")) errors.expense_kind = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!isFrequency(form.frequency)) errors.frequency = "required";
  if (!DATE.test(form.starts_on ?? "")) errors.starts_on = "dateInvalid";
  if (amount === null) errors.amount = "amountInvalid";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = {
    label: text(form.label, 160),
    account_id: form.account_id,
    rubric: form.rubric,
    expense_kind: form.expense_kind,
    currency: form.currency,
    amount,
    frequency: form.frequency,
    starts_on: form.starts_on,
    active: form.active !== "off",
  };
  const query =
    itemId === null
      ? context.supabase.from("fin_recurring_items").insert({ ...values, organization_id: context.organizationId })
      : context.supabase.from("fin_recurring_items").update(values).eq("id", itemId);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** The year's budget: income lines and the expense headings budgeted by hand, in dollars. */
export async function saveBudget(year: number, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const rows: { direction: "in" | "out"; line_key: string; amount: number }[] = [];
  const read = (direction: "in" | "out", key: string, field: string) => {
    const raw = (form[field] ?? "").trim();
    const amount = raw === "" || /^0+([.,]0+)?$/.test(raw) ? 0 : parseAmount(raw);
    if (amount === null) errors[field] = "amountInvalid";
    else rows.push({ direction, line_key: key, amount });
  };
  BUDGET_INCOME.forEach((key, index) => read("in", key, `in_${index}`));
  BUDGET_EXPENSE.forEach((key) => read("out", key, `out_${key}`));
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: before } = await context.supabase.from("fin_budget_lines").select("direction, line_key, months").eq("organization_id", context.organizationId).eq("year", year).not("months", "is", null);
  // Months already typed keep their proportions when the year's amount changes.
  const months = (row: (typeof rows)[number]) => {
    const typed = before?.find((line) => line.direction === row.direction && line.line_key === row.line_key)?.months;
    const sum = (typed ?? []).reduce((total, value) => total + Number(value), 0);
    return typed && sum > 0 && row.amount > 0 ? typed.map((value) => Math.round((Number(value) * row.amount * 100) / sum) / 100) : null;
  };
  const { data, error } = await context.supabase
    .from("fin_budget_lines")
    .upsert(rows.map((row) => ({ ...row, months: months(row), year, organization_id: context.organizationId })), { onConflict: "organization_id,year,direction,line_key" })
    .select("id");
  if (error) return failure(error);
  refresh();
  return data && data.length > 0 ? { ok: true } : fail("notAllowed");
}

/** Creates a special project, or updates its description, target, progress and status. */
export async function saveProject(projectId: string | null, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  if (projectId !== null && !validId(projectId)) return fail("invalid");
  const target = (form.target_amount ?? "").trim() === "" ? 0 : parseAmount(form.target_amount);
  if (!text(form.name, 160)) errors.name = "required";
  if (target === null) errors.target_amount = "amountInvalid";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (form.account_id && form.account_id !== "own" && !validId(form.account_id)) errors.account_id = "required";
  if (target === 0) errors.target_amount = "amountInvalid";
  if (form.starts_on && form.ends_on && form.ends_on < form.starts_on) errors.ends_on = "endBeforeStart";
  for (const field of ["starts_on", "ends_on"]) if (form[field] && !DATE.test(form[field]!)) errors[field] = "dateInvalid";
  if (Object.keys(errors).length > 0 || target === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = {
    name: text(form.name, 160),
    category: text(form.category, 80) || null,
    description: text(form.description, 2000) || null,
    target_amount: target,
    currency: form.currency,
    lead_name: text(form.lead_name, 120) || null,
    starts_on: form.starts_on || null,
    ends_on: form.ends_on || null,
    account_id: form.account_id || null,
  };
  if (values.account_id === "own") {
    // A project keeps its money in a cash box of its own name.
    const { data: home } = await context.supabase.from("fin_accounts").select("branch_id").eq("organization_id", context.organizationId).order("created_at").limit(1).maybeSingle();
    if (!home) return fail("invalid", { account_id: "required" });
    const { data: box, error } = await context.supabase.from("fin_accounts").insert({ organization_id: context.organizationId, branch_id: home.branch_id, name: values.name.slice(0, 120), description: "Caisse du projet", kind: "project" }).select("id").maybeSingle();
    if (error) return failure(error);
    if (!box) return fail("notAllowed");
    values.account_id = box.id;
  }
  if (projectId === null) {
    const { data: account } = values.account_id ? await context.supabase.from("fin_accounts").select("branch_id").eq("id", values.account_id).maybeSingle() : { data: null };
    const { data: first } = account ? { data: account } : await context.supabase.from("fin_accounts").select("branch_id").eq("organization_id", context.organizationId).order("created_at").limit(1).maybeSingle();
    if (!first) return fail("invalid", { account_id: "required" });
    const { data, error } = await context.supabase.from("fin_projects").insert({ ...values, organization_id: context.organizationId, branch_id: first.branch_id }).select("id").maybeSingle();
    if (error) return failure(error);
    refresh();
    return data ? { ok: true, id: data.id } : fail("notAllowed");
  }
  const { data, error } = await context.supabase.from("fin_projects").update(values).eq("id", projectId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** A pledge made towards a project. */
export async function addPledge(projectId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(projectId)) return fail("invalid");
  const form = readForm(formData);
  // No amount yet: the pledge is "to confirm".
  const amount = /^\s*(0+([.,]0+)?)?\s*$/.test(form.amount ?? "") ? 0 : parseAmount(form.amount);
  const now = form.now === "on";
  const errors: Record<string, string> = {};
  if (now && amount === 0) errors.amount = "amountInvalid";
  if (now && !validId(form.account_id ?? "")) errors.account_id = "required";
  if (!text(form.pledger_name, 160)) errors.pledger_name = "required";
  if (amount === null) errors.amount = "amountInvalid";
  if (form.pledged_on && !DATE.test(form.pledged_on)) errors.pledged_on = "dateInvalid";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("fin_pledges")
    .insert({ organization_id: context.organizationId, project_id: projectId, pledger_name: text(form.pledger_name, 160), phone: text(form.phone, 40) || null, amount, pledged_on: form.pledged_on || null })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  if (now) {
    const [{ data: project }, name] = [await context.supabase.from("fin_projects").select("currency").eq("id", projectId).maybeSingle(), text(form.pledger_name, 160)];
    const { error: unpaid } = await context.supabase.from("fin_entries").insert({ organization_id: context.organizationId, account_id: form.account_id, entry_date: form.pledged_on || new Date().toISOString().slice(0, 10), direction: "in", currency: project?.currency ?? "USD", amount, category: "Offrande spéciale", payment_method: "cash", note: `Libération de souscription · ${name}`.slice(0, 600), project_id: projectId, pledge_id: data.id });
    if (unpaid) {
      refresh();
      return refusal(unpaid);
    }
  }
  refresh();
  return { ok: true, id: data.id };
}

/** Money received against a pledge. It enters the journal as a special offering, awaiting validation. */
export async function recordRelease(projectId: string, pledgeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(projectId) || !validId(pledgeId)) return fail("invalid");
  const form = readForm(formData);
  const amount = parseAmount(form.amount);
  const errors: Record<string, string> = {};
  if (amount === null) errors.amount = "amountInvalid";
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!DATE.test(form.entry_date ?? "")) errors.entry_date = "dateInvalid";
  const payment = readPayment(form);
  if (!payment.ok) Object.assign(errors, payment.errors);
  if (Object.keys(errors).length > 0 || amount === null || !payment.ok) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: pledge } = await context.supabase.from("fin_pledges").select("id, pledger_name").eq("id", pledgeId).eq("project_id", projectId).maybeSingle();
  if (!pledge) return fail("notAllowed");
  const { data, error } = await context.supabase
    .from("fin_entries")
    .insert({ organization_id: context.organizationId, account_id: form.account_id, entry_date: form.entry_date, direction: "in", currency: form.currency, amount, category: "Offrande spéciale", note: `Libération de souscription · ${pledge.pledger_name}`.slice(0, 600), project_id: projectId, pledge_id: pledgeId, ...payment.value })
    .select("id")
    .maybeSingle();
  if (error) return refusal(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Closes a month: no entry can be added to it or validated in it afterwards. */
export async function closeMonth(formData: FormData): Promise<ActionResult> {
  const month = readForm(formData).month ?? "";
  if (!MONTH.test(month)) return fail("invalid", { month: "dateInvalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_close_month", { p_organization_id: context.organizationId, p_month: `${month}-01` });
  if (error) return refusal(error);
  refresh();
  return { ok: true };
}

/** Reopens a closed month, with the reason. For the council only. */
export async function reopenMonth(month: string, formData: FormData): Promise<ActionResult> {
  if (!MONTH.test(month)) return fail("invalid");
  const reason = text(readForm(formData).reason, 300);
  if (!reason) return fail("invalid", { reason: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_reopen_month", { p_organization_id: context.organizationId, p_month: `${month}-01`, p_reason: reason });
  if (error) return refusal(error);
  refresh();
  return { ok: true };
}

/** A cash count: what is in the box, to set against what the journal expects. */
export async function recordCount(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const raw = (form.counted ?? "").trim();
  const counted = /^0+([.,]0+)?$/.test(raw) ? 0 : parseAmount(raw);
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!DATE.test(form.counted_on ?? "")) errors.counted_on = "dateInvalid";
  if (counted === null) errors.counted = "amountInvalid";
  if (!text(form.witness, 120)) errors.witness = "required";
  if (Object.keys(errors).length > 0 || counted === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_record_count", { p_account: form.account_id, p_on: form.counted_on, p_currency: form.currency, p_counted: counted, p_witness: text(form.witness, 120), p_note: text(form.note, 300) || null, p_bills: readBills(form.bills, form.currency ?? "USD") });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: data ?? undefined };
}

export async function decideCount(countId: string, decision: "validated" | "rejected"): Promise<ActionResult> {
  if (!validId(countId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_decide_count", { p_count: countId, p_decision: decision });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: countId };
}

/** A gift from a named giver. Once validated by another person it gets its receipt number. */
export async function recordGift(personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(personId)) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const amount = parseAmount(form.amount);
  if (!(INCOME_CATEGORIES as readonly string[]).includes(form.category ?? "")) errors.category = "required";
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!DATE.test(form.entry_date ?? "")) errors.entry_date = "dateInvalid";
  if (amount === null) errors.amount = "amountInvalid";
  const payment = readPayment(form);
  if (!payment.ok) Object.assign(errors, payment.errors);
  if (Object.keys(errors).length > 0 || amount === null || !payment.ok) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("fin_entries")
    .insert({
      organization_id: context.organizationId,
      account_id: form.account_id,
      entry_date: form.entry_date,
      direction: "in",
      currency: form.currency,
      amount: form.currency === "CDF" ? Math.round(amount) : amount,
      category: form.category,
      person_id: personId,
      note: text(form.note, 300) || null,
      ...payment.value,
    })
    .select("id")
    .maybeSingle();
  if (error) return refusal(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** Reads a balance that may be zero or negative ("-1 250,50"). */
function parseBalance(raw: string | undefined): number | null {
  const cleaned = (raw ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".").replace(/^\u2212/, "-");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Math.abs(value) <= 1e11 ? value : null;
}

/** Records a statement: its closing balance and the entries it shows. Another person then checks it. */
export async function reconcileAccount(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const balance = parseBalance(form.statement_balance);
  const entries = formData.getAll("entry").map(String).filter(validId);
  if (!validId(form.account_id ?? "")) errors.account_id = "required";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (!DATE.test(form.statement_date ?? "")) errors.statement_date = "dateInvalid";
  if (balance === null) errors.statement_balance = "amountInvalid";
  if (Object.keys(errors).length > 0 || balance === null) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("fin_reconcile", {
    p_account: form.account_id,
    p_currency: form.currency,
    p_statement_date: form.statement_date,
    p_statement_balance: balance,
    p_entries: [...new Set(entries)],
    p_note: text(form.note, 300) || null,
  });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: data ?? undefined };
}

export async function decideReconciliation(reconciliationId: string, decision: "validated" | "rejected"): Promise<ActionResult> {
  if (!validId(reconciliationId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("fin_decide_reconciliation", { p_reconciliation: reconciliationId, p_decision: decision });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: reconciliationId };
}

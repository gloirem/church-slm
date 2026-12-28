"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { BUDGET_EXPENSE, BUDGET_INCOME, CURRENCIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, isRubric, parseAmount } from "./model";

const validId = (value: string | undefined): value is string => UUID_SCHEMA.safeParse(value ?? "").success;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);
const optionalAmount = (value: string | undefined) => (/^\s*(0+([.,]0+)?)?\s*$/.test(value ?? "") ? 0 : parseAmount(value));
const percent = (value: string | undefined): number | null => {
  const cleaned = (value ?? "").replace(/[\s\u00a0\u202f%]/g, "").replace(",", ".").replace(/^[\u2212\u2013]/, "-");
  if (cleaned === "") return 0;
  const number = /^[+-]?\d{1,4}(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : NaN;
  return number > -100 && number <= 1000 ? number : null;
};
function refusal(error: { code?: string; message?: string }): ActionResult {
  if (error.code === "P0001" && (error.message ?? "").includes("month closed")) return fail("monthClosed");
  if (error.code === "P0005") return fail("invalid", { amount: "belowPaid" });
  return failure(error);
}
type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
/** Runs one database function and refreshes the page. */
async function run(call: (context: Context) => PromiseLike<{ error: { code?: string; message?: string } | null }>): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await call(context);
  if (error) return refusal(error);
  refresh();
  return { ok: true };
}

/** One receipt of the monthly grid: typed, corrected, or emptied with a zero. */
export async function saveGridReceipt(accountId: string, currency: string, day: string, category: string, raw: string): Promise<ActionResult> {
  const amount = optionalAmount(raw);
  if (amount === null) return fail("invalid", { cell: "amountInvalid" });
  if (!validId(accountId) || !DATE.test(day) || !(CURRENCIES as readonly string[]).includes(currency) || !(INCOME_CATEGORIES as readonly string[]).includes(category)) return fail("invalid");
  return run(({ supabase }) => supabase.rpc("fin_grid_in", { p_account: accountId, p_on: day, p_currency: currency, p_category: category, p_amount: currency === "CDF" ? Math.round(amount) : amount }));
}
/** An expense typed in the grid before, changed or taken back until its first signature. */
export async function changeGridExpense(requestId: string, raw: string): Promise<ActionResult> {
  const amount = optionalAmount(raw);
  if (amount === null) return fail("invalid", { cell: "amountInvalid" });
  if (!validId(requestId)) return fail("invalid");
  return run(({ supabase }) => supabase.rpc("fin_grid_change", { p_request: requestId, p_amount: amount }));
}
/** A new expense of the grid becomes a request that follows the approval circuit. */
export async function openGridExpense(accountId: string, currency: string, day: string, category: string, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const amount = parseAmount(form.amount);
  const kind = (["fixe", "courante", "ponctuelle"] as const)[(EXPENSE_CATEGORIES as readonly string[]).indexOf(category)];
  const justification = text(form.justification, 600);
  const errors: Record<string, string> = {};
  if (amount === null) errors.amount = "amountInvalid";
  if (!text(form.subject, 160)) errors.subject = "required";
  if (!isRubric(form.rubric)) errors.rubric = "required";
  if (justification.length < (form.rubric === "autres" ? 30 : 15)) errors.justification = "tooShort";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  if (!validId(accountId) || !DATE.test(day) || !(CURRENCIES as readonly string[]).includes(currency) || !kind) return fail("invalid");
  return run(({ supabase }) =>
    supabase.rpc("fin_grid_out", { p_account: accountId, p_on: day, p_currency: currency, p_kind: kind, p_amount: amount, p_rubric: form.rubric!, p_subject: text(form.subject, 160), p_beneficiary: text(form.beneficiary, 160) || null, p_justification: justification }),
  );
}

export async function cancelCollection(collectionId: string): Promise<ActionResult> {
  return validId(collectionId) ? run(({ supabase }) => supabase.rpc("fin_cancel_collection", { p_collection: collectionId })) : fail("invalid");
}
/** Validates, in one go, every amount of an income sheet or every payment of a pledge recorded by somebody else. */
export async function validateTogether(field: "collection_id" | "pledge_id", id: string): Promise<ActionResult> {
  if (!validId(id) || (field !== "collection_id" && field !== "pledge_id")) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("fin_entries").update({ status: "validated" }).eq(field, id).eq("status", "pending").neq("entered_by", context.userId).select("id");
  if (error) return refusal(error);
  refresh();
  return data && data.length > 0 ? { ok: true, id } : fail("notAllowed");
}
/** Takes back an entry its author recorded, while nobody has validated it. */
export async function cancelEntry(entryId: string): Promise<ActionResult> {
  return validId(entryId) ? run(({ supabase }) => supabase.rpc("fin_cancel_entry", { p_entry: entryId })) : fail("invalid");
}
export async function regulariseCount(countId: string): Promise<ActionResult> {
  return validId(countId) ? run(({ supabase }) => supabase.rpc("fin_regularise_count", { p_count: countId })) : fail("invalid");
}

/** Says, afterwards, what an expense without justification paid for, and files it under its heading. */
export async function explainEntry(entryId: string, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const explanation = text(form.explanation, 400);
  const errors: Record<string, string> = {};
  if (!isRubric(form.rubric)) errors.rubric = "required";
  if (explanation.length < (form.rubric === "autres" ? 30 : 15)) errors.explanation = "tooShort";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  if (!validId(entryId)) return fail("invalid");
  return run(({ supabase }) => supabase.rpc("fin_explain_entry", { p_entry: entryId, p_rubric: form.rubric!, p_explanation: explanation, p_beneficiary: text(form.beneficiary, 120) || null }));
}

const budgetKey = (direction: string, key: string) => (direction === "in" ? (BUDGET_INCOME as readonly string[]).includes(key) : direction === "out" && (BUDGET_EXPENSE as readonly string[]).includes(key));
/** The twelve months of a budget line. `extra` is the part the page adds from the activities, which is not stored here. */
export async function saveBudgetMonths(year: number, direction: "in" | "out", key: string, extra: number, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || !budgetKey(direction, key) || !Number.isFinite(extra)) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const months = Array.from({ length: 12 }, (_, i) => {
    const amount = optionalAmount(form[`m${i}`]);
    if (amount === null) errors[`m${i}`] = "amountInvalid";
    return amount ?? 0;
  });
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const sum = Math.round(months.reduce((total, value) => total + value, 0) * 100) / 100;
  const amount = Math.max(0, Math.round((sum + extra) * 100) / 100);
  return run(({ supabase, organizationId }) =>
    supabase.from("fin_budget_lines").upsert({ organization_id: organizationId, year, direction, line_key: key, amount, months: sum > 0 ? months : null }, { onConflict: "organization_id,year,direction,line_key" }),
  );
}
/** Forgets the months typed: the year follows the trend again. */
export async function clearBudgetMonths(year: number, direction: "in" | "out", key: string): Promise<ActionResult> {
  if (!Number.isInteger(year) || !budgetKey(direction, key)) return fail("invalid");
  return run(({ supabase, organizationId }) => supabase.from("fin_budget_lines").update({ months: null }).eq("organization_id", organizationId).eq("year", year).eq("direction", direction).eq("line_key", key));
}
/** The change planned for each scheduled cost, for one year. */
export async function saveItemChanges(year: number, ids: string[], formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || !ids.every(validId)) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const values = ids.map((id) => {
    const value = percent(form[`p_${id}`]);
    if (value === null) errors[`p_${id}`] = "percentInvalid";
    return { id, value: value ?? 0 };
  });
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  for (const row of values) {
    const { error } = await context.supabase.rpc("fin_item_change", { p_item: row.id, p_year: year, p_percent: row.value });
    if (error) return refusal(error);
  }
  refresh();
  return { ok: true };
}

export interface NextYearBase {
  lines: { direction: "in" | "out"; key: string; base: number }[];
  /** Scheduled costs: this year's amount for one date, and the catalogue amount the change is counted from. */
  items: { id: string; base: number; amount: number }[];
}
/** Writes next year's budget from this one, each line with its own change in percent. */
export async function prepareYear(year: number, base: NextYearBase, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2021 || year > 2100 || !base.items.every((item) => validId(item.id)) || !base.lines.every((line) => budgetKey(line.direction, line.key))) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  const read = (name: string) => {
    const value = percent(form[name]);
    if (value === null) errors[name] = "percentInvalid";
    return value ?? 0;
  };
  const lines = base.lines.map((line, index) => ({ ...line, amount: Math.round(Number(line.base) * (100 + read(`l${index}`))) / 100 }));
  const items = base.items.map((item, index) => {
    const amount = Math.round(Number(item.base) * (100 + read(`i${index}`))) / 100;
    return { id: item.id, change: item.amount > 0 ? Math.round((amount / item.amount - 1) * 10000) / 100 : 0 };
  });
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  if (lines.length > 0) {
    const { data, error } = await context.supabase
      .from("fin_budget_lines")
      .upsert(lines.map((line) => ({ organization_id: context.organizationId, year, direction: line.direction, line_key: line.key, amount: line.amount, months: null })), { onConflict: "organization_id,year,direction,line_key" })
      .select("id");
    if (error) return refusal(error);
    if (!data || data.length === 0) return fail("notAllowed");
  }
  for (const item of items) {
    const { error } = await context.supabase.rpc("fin_item_change", { p_item: item.id, p_year: year, p_percent: item.change });
    if (error) return refusal(error);
  }
  refresh();
  return { ok: true, id: String(year) };
}

/** The remark of the person in charge on a line of the report. Empty removes it. */
export async function commentReport(from: string, to: string, key: string, formData: FormData): Promise<ActionResult> {
  if (!DATE.test(from) || !DATE.test(to) || key.length > 80) return fail("invalid");
  const body = text(readForm(formData).comment, 500);
  return run(({ supabase, organizationId }) => supabase.rpc("fin_report_comment", { p_organization_id: organizationId, p_from: from, p_to: to, p_key: key, p_body: body || null }));
}

const share = (value: string | undefined) => (/^\d{1,3}$/.test((value ?? "").trim()) && Number(value) <= 100 ? Number(value) : null);
/** A progress step of a project, with what was reached. The last one closes it. */
export async function addProjectStep(projectId: string, close: boolean, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const progress = share(form.percent);
  const errors: Record<string, string> = {};
  if (progress === null) errors.percent = "percentInvalid";
  if (!text(form.comment, 1000)) errors.comment = "required";
  if (Object.keys(errors).length > 0 || progress === null) return fail("invalid", errors);
  if (!validId(projectId)) return fail("invalid");
  return run(({ supabase }) => supabase.rpc("fin_project_step", { p_project: projectId, p_percent: progress, p_comment: text(form.comment, 980), p_close: close }));
}
export async function correctProjectStep(projectId: string, index: number, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const progress = share(form.percent);
  const errors: Record<string, string> = {};
  if (progress === null) errors.percent = "percentInvalid";
  if (!text(form.comment, 1000)) errors.comment = "required";
  if (!text(form.reason, 300)) errors.reason = "required";
  if (Object.keys(errors).length > 0 || progress === null) return fail("invalid", errors);
  if (!validId(projectId) || !Number.isInteger(index)) return fail("invalid");
  return run(({ supabase }) => supabase.rpc("fin_project_correct", { p_project: projectId, p_index: index, p_percent: progress, p_comment: text(form.comment, 1000), p_reason: text(form.reason, 300) }));
}

export async function changePledge(pledgeId: string, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const amount = optionalAmount(form.amount);
  const errors: Record<string, string> = {};
  if (!text(form.pledger_name, 160)) errors.pledger_name = "required";
  if (amount === null) errors.amount = "amountInvalid";
  if (Object.keys(errors).length > 0 || amount === null) return fail("invalid", errors);
  if (!validId(pledgeId)) return fail("invalid");
  return run(({ supabase }) => supabase.rpc("fin_pledge_change", { p_pledge: pledgeId, p_name: text(form.pledger_name, 160), p_amount: amount, p_phone: text(form.phone, 40) || null, p_reason: text(form.reason, 300) || null }));
}
/** Puts several pledges back to "to confirm". */
export async function unconfirmPledges(projectId: string, formData: FormData): Promise<ActionResult> {
  const ids = formData.getAll("pledge").map(String).filter(validId);
  if (!validId(projectId)) return fail("invalid");
  if (ids.length === 0) return fail("invalid", { pledge: "required" });
  return run(({ supabase }) => supabase.rpc("fin_pledges_unconfirm", { p_project: projectId, p_pledges: ids, p_reason: text(readForm(formData).reason, 300) || null }));
}
export async function anonymisePledge(pledgeId: string): Promise<ActionResult> {
  return validId(pledgeId) ? run(({ supabase }) => supabase.rpc("fin_pledge_anonymise", { p_pledge: pledgeId })) : fail("invalid");
}

export async function saveTeamPost(postId: string | null, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  if (!text(form.post, 120)) errors.post = "required";
  if (!["treasurer", "finance", "pastor", "council", "auditor"].includes(form.duty ?? "")) errors.duty = "required";
  if (form.reports_to && (!validId(form.reports_to) || form.reports_to === postId)) errors.reports_to = "optionInvalid";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  if (postId !== null && !validId(postId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = { post: text(form.post, 120), holder: text(form.holder, 120) || null, duty: form.duty!, phone: text(form.phone, 40) || null, duties: text(form.duties, 2000) || null, reports_to: form.reports_to || null, active: form.active !== "off" };
  const query = postId === null ? context.supabase.from("fin_team").insert({ ...values, organization_id: context.organizationId, position: 90 }) : context.supabase.from("fin_team").update(values).eq("id", postId);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}
/** Writes the usual posts of a church's finance team, in the page's words, ready to be completed with names. */
export async function startTeam(posts: { key: string; post: string; duty: string; duties: string; under: string | null }[]): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { count } = await context.supabase.from("fin_team").select("id", { count: "exact", head: true }).eq("organization_id", context.organizationId);
  if (count) return fail("duplicate");
  const ids = new Map(posts.map((post) => [post.key, crypto.randomUUID() as string]));
  // Whoever is reported to must exist first.
  const { data, error } = await context.supabase
    .from("fin_team")
    .insert(posts.slice(0, 12).map((post, index) => ({ id: ids.get(post.key)!, organization_id: context.organizationId, post: text(post.post, 120), duty: post.duty, duties: text(post.duties, 2000), position: index, reports_to: post.under ? (ids.get(post.under) ?? null) : null })))
    .select("id");
  if (error) return failure(error);
  refresh();
  return data && data.length > 0 ? { ok: true } : fail("notAllowed");
}

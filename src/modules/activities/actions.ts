"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { CURRENCIES, parseAmount } from "@/modules/finance/model";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { isCategory } from "./model";

const validId = (value: string | undefined): value is string => UUID_SCHEMA.safeParse(value ?? "").success;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string | undefined): value is string => DATE.test(value ?? "") && !Number.isNaN(Date.parse(value ?? ""));
const text = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);
const wholeOrEmpty = (value: string | undefined) => /^\s*\d{0,6}\s*$/.test(value ?? "");
const validYear = (year: number) => Number.isInteger(year) && year >= 2000 && year <= 2100;

type Call = (supabase: Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>["supabase"], organizationId: string) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
/** Runs one database call as the signed-in person and shows the page again. */
async function run(call: Call, id?: string): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await call(context.supabase, context.organizationId);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: id ?? (typeof data === "string" ? data : undefined) };
}

export async function saveActivity(activityId: string | null, startsOn: string | null, formData: FormData): Promise<ActionResult> {
  if (activityId !== null && !validId(activityId)) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  if (text(form.title, 160).length < 2) errors.title = "required";
  if (!isCategory(form.category)) errors.category = "required";
  if (!isDate(form.starts_on)) errors.starts_on = "required";
  if (form.ends_on && !isDate(form.ends_on)) errors.ends_on = "required";
  if (activityId === null && !validId(form.branch_id)) errors.branch_id = "required";
  if (!wholeOrEmpty(form.expected)) errors.expected = "numberInvalid";
  const start = form.starts_on ?? "";
  const end = form.ends_on || start;
  if (!errors.starts_on && !errors.ends_on && end < start) errors.ends_on = "endBeforeStart";
  const speakers: Record<string, string>[] = [];
  for (let index = 0; index < 40; index++) {
    const name = text(form[`sp${index}_name`], 160);
    const from = form[`sp${index}_from`] ?? "";
    const to = form[`sp${index}_to`] || from;
    if (!name) continue;
    // Periods left as they were follow the activity when it moves, so they are only compared when the first day stays.
    if (from || to) {
      if (!isDate(from) || !isDate(to) || to < from || ((startsOn === null || startsOn === start) && (from < start || to > end))) errors[`sp${index}_from`] = "periodOutside";
    }
    speakers.push({ name, from_on: from, to_on: to, topic: text(form[`sp${index}_topic`], 200), contact: text(form[`sp${index}_contact`], 120) });
  }
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const sheet = {
    title: text(form.title, 160), category: form.category, starts_on: start, ends_on: end, dates_to_confirm: form.dates_to_confirm === "on", status: form.status === "cancelled" ? "cancelled" : "planned",
    goal: text(form.goal, 500), description: text(form.description, 2000), theme: text(form.theme, 200), place: text(form.place, 200), audience: text(form.audience, 200), lead: text(form.lead, 160),
    expected: (form.expected ?? "").trim(), notes: text(form.notes, 2000), speakers,
  };
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("act_save", { p_activity: activityId, p_branch: activityId === null ? form.branch_id! : null, p: sheet });
  if (error?.code === "22023" && speakers.length > 0) return fail("invalid", { sp0_from: "periodOutside" });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data ?? activityId ?? undefined };
}

export async function removeActivity(activityId: string): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  return run((supabase) => supabase.rpc("act_remove", { p_activity: activityId }), activityId);
}

export async function saveLine(activityId: string, lineId: string | null, direction: "in" | "out", formData: FormData): Promise<ActionResult> {
  if (!validId(activityId) || (lineId !== null && !validId(lineId))) return fail("invalid");
  const form = readForm(formData);
  const amount = /^\s*0+([.,]0+)?\s*$/.test(form.amount ?? "") ? 0 : parseAmount(form.amount);
  const errors: Record<string, string> = {};
  if (!text(form.label, 160)) errors.label = "required";
  if (amount === null) errors.amount = "amountInvalid";
  if (amount === null || Object.keys(errors).length > 0) return fail("invalid", errors);
  return run((supabase) => supabase.rpc("act_line_save", { p_activity: activityId, p_line: lineId, p_direction: direction, p_label: text(form.label, 160), p_amount: amount }));
}
export async function removeLine(lineId: string): Promise<ActionResult> {
  if (!validId(lineId)) return fail("invalid");
  return run((supabase) => supabase.rpc("act_line_remove", { p_line: lineId }));
}

export async function saveTask(activityId: string, taskId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(activityId) || (taskId !== null && !validId(taskId))) return fail("invalid");
  const form = readForm(formData);
  if (!text(form.label, 200)) return fail("invalid", { label: "required" });
  return run((supabase) => supabase.rpc("act_task_save", { p_activity: activityId, p_task: taskId, p_label: text(form.label, 200), p_owner: text(form.owner, 160) || null, p_due_on: isDate(form.due_on) ? form.due_on : null }));
}
export async function setTaskDone(taskId: string, done: boolean): Promise<ActionResult> {
  if (!validId(taskId)) return fail("invalid");
  return run((supabase) => supabase.rpc("act_task_done", { p_task: taskId, p_done: done }));
}
export async function removeTask(taskId: string): Promise<ActionResult> {
  if (!validId(taskId)) return fail("invalid");
  return run((supabase) => supabase.rpc("act_task_remove", { p_task: taskId }));
}
export async function createStandardTasks(activityId: string): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  return run((supabase) => supabase.rpc("act_tasks_standard", { p_activity: activityId }));
}

/** Saves the results; `close` also closes the activity. */
export async function saveResults(activityId: string, close: boolean, formData: FormData): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  if (!wholeOrEmpty(form.participants)) errors.participants = "numberInvalid";
  if (!wholeOrEmpty(form.new)) errors.new = "numberInvalid";
  const cost = !form.cost?.trim() ? "" : /^\s*0+([.,]0+)?\s*$/.test(form.cost) ? 0 : parseAmount(form.cost);
  if (cost === null) errors.cost = "amountInvalid";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const results = { participants: (form.participants ?? "").trim(), new: (form.new ?? "").trim(), cost: String(cost), good: text(form.good, 2000), improve: text(form.improve, 2000) };
  return run((supabase) => supabase.rpc("act_results", { p_activity: activityId, p: results, p_status: close ? "done" : null }));
}
export async function reopenActivity(activityId: string): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  return run((supabase) => supabase.rpc("act_results", { p_activity: activityId, p: null, p_status: "planned" }));
}

export async function validateYear(year: number): Promise<ActionResult> {
  if (!validYear(year)) return fail("invalid");
  return run((supabase, organization) => supabase.rpc("act_validate_year", { p_organization_id: organization, p_year: year }));
}
export async function closePast(year: number): Promise<ActionResult> {
  if (!validYear(year)) return fail("invalid");
  return run((supabase, organization) => supabase.rpc("act_close_past", { p_organization_id: organization, p_year: year }));
}
export async function copyYear(year: number): Promise<ActionResult> {
  if (!validYear(year)) return fail("invalid");
  return run((supabase, organization) => supabase.rpc("act_copy_year", { p_organization_id: organization, p_year: year }));
}

/** Asks finance for money for this activity; the request follows the usual signatures. */
export async function requestFunds(activityId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  const form = readForm(formData);
  const amount = parseAmount(form.amount);
  const errors: Record<string, string> = {};
  if (!validId(form.account_id)) errors.account_id = "required";
  if (text(form.subject, 160).length < 3) errors.subject = "required";
  if (amount === null) errors.amount = "amountInvalid";
  if (!(CURRENCIES as readonly string[]).includes(form.currency ?? "")) errors.currency = "required";
  if (text(form.justification, 600).length < 15) errors.justification = "tooShort";
  if (amount === null || Object.keys(errors).length > 0) return fail("invalid", errors);
  return run((supabase) =>
    supabase.rpc("act_request_funds", {
      p_activity: activityId, p_account: form.account_id!, p_currency: form.currency!, p_amount: amount, p_due_on: isDate(form.due_on) ? form.due_on : null,
      p_subject: text(form.subject, 160), p_justification: text(form.justification, 600),
    }),
  );
}

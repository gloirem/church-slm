"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  BUDGET_RUBRICS,
  ITEM_KINDS,
  MEMBER_ROLES,
  OBJECTIVE_PERIODS,
  OBJECTIVE_STATUSES,
  periodStart,
  REPORT_PERIODS,
  TASK_PRIORITIES,
} from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const optionalClock = z.string().trim().default("").pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const count = z.string().trim().default("").pipe(z.string().regex(/^\d{0,6}$/, "amountInvalid")).transform((value) => (value === "" ? null : Number(value)));
const percent = z.coerce.number("amountInvalid").int("amountInvalid").min(0, "amountInvalid").max(100, "amountInvalid");
const amount = z.string().trim().transform((value) => Number(value.replace(/\s/g, "").replace(",", "."))).pipe(z.number("amountInvalid").positive("amountInvalid").max(10_000_000, "amountInvalid"));
const checked = z.string().default("").transform((value) => value === "on" || value === "true");

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
async function write<S extends z.ZodType>(
  schema: S | null,
  formData: FormData | null,
  run: (context: Context, values: z.infer<S>) => PromiseLike<{ error: { code?: string; message?: string } | null; data?: unknown }>,
): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as z.infer<S>);
  if (error) return failure(error);
  if (data === null) return fail("notAllowed");
  const id = data && typeof data === "object" && "id" in data && typeof data.id === "string" ? data.id : typeof data === "string" ? data : "ok";
  refresh();
  return { ok: true, id };
}
const idOnly = (id: string, run: (context: Context) => PromiseLike<{ error: { code?: string; message?: string } | null; data?: unknown }>) =>
  validId(id) ? write(null, null, run) : Promise.resolve(fail("invalid"));

// Registry -------------------------------------------------------------------

const ministrySchema = z.object({
  name: required(120),
  kind: option(["ministry", "department"] as const).default("ministry"),
  branch_id: optionalUuid,
  purpose: text(1000),
});
const codeFrom = (name: string) =>
  `${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "m"}_${Math.random().toString(36).slice(2, 6)}`;
export async function createMinistry(formData: FormData): Promise<ActionResult> {
  return write(ministrySchema, formData, (context, values) =>
    context.supabase.from("ministries").insert({ organization_id: context.organizationId, code: codeFrom(values.name), ...values }).select("id").maybeSingle(),
  );
}
export async function createDefaultMinistries(): Promise<ActionResult> {
  return write(null, null, (context) => context.supabase.rpc("ministries_create_defaults", { p_organization_id: context.organizationId }));
}
const editSchema = z.object({ name: required(120), purpose: text(1000), meeting_time: text(120), status: option(["active", "archived"] as const) });
export async function updateMinistry(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(editSchema, formData, (context, values) => context.supabase.from("ministries").update(values).eq("id", ministryId).select("id").maybeSingle());
}

// Members ----------------------------------------------------------------------

const memberSchema = z.object({ person_id: uuid, role: option(MEMBER_ROLES) });
export async function setMember(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(memberSchema, formData, (context, values) => context.supabase.rpc("ministry_set_member", { p_ministry: ministryId, p_person: values.person_id, p_role: values.role }));
}
const leaveSchema = z.object({ reason: text(200) });
export async function removeMember(ministryId: string, personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || !validId(personId)) return fail("invalid");
  return write(leaveSchema, formData, (context, values) => context.supabase.rpc("ministry_remove_member", { p_ministry: ministryId, p_person: personId, p_reason: values.reason }).then((result) => ({ ...result, data: result.error ? undefined : "ok" })));
}
const transferSchema = z.object({ to: uuid });
export async function transferMember(ministryId: string, personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || !validId(personId)) return fail("invalid");
  return write(transferSchema, formData, (context, values) => context.supabase.rpc("ministry_transfer_member", { p_from: ministryId, p_to: values.to, p_person: personId }));
}
const detailsSchema = z.object({ skills: text(300), availability: text(300) });
export async function saveMemberDetails(ministryId: string, personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || !validId(personId)) return fail("invalid");
  return write(detailsSchema, formData, (context, values) =>
    context.supabase.rpc("ministry_member_details", { p_ministry: ministryId, p_person: personId, p_skills: values.skills, p_availability: values.availability }).then((result) => ({ ...result, data: result.error ? undefined : "ok" })),
  );
}

// Activities, meetings, attendance ---------------------------------------------

const activitySchema = z.object({
  kind: option(ACTIVITY_KINDS),
  title: required(160),
  starts_on: date,
  starts_at: optionalClock,
  ends_on: optionalDate,
  location: text(160),
  description: text(2000),
});
export async function addActivity(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(activitySchema, formData, (context, values) =>
    context.supabase.from("ministry_activities").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle(),
  );
}
const outcomeSchema = z.object({ status: option(ACTIVITY_STATUSES), participants: count, outcome: text(2000) });
export async function recordOutcome(activityId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  return write(outcomeSchema, formData, (context, values) => context.supabase.from("ministry_activities").update(values).eq("id", activityId).select("id").maybeSingle());
}
const itemSchema = z.object({ kind: option(ITEM_KINDS), body: required(1000), owner_person_id: optionalUuid, due_on: optionalDate });
export async function addMeetingItem(activityId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  return write(itemSchema, formData, (context, values) =>
    context.supabase.from("ministry_meeting_items").insert({ organization_id: context.organizationId, activity_id: activityId, ...values }).select("id").maybeSingle(),
  );
}
export async function toggleMeetingItem(itemId: string, done: boolean): Promise<ActionResult> {
  return idOnly(itemId, (context) => context.supabase.from("ministry_meeting_items").update({ done }).eq("id", itemId).select("id").maybeSingle());
}
/** Who was there: one tick per current member; unticked members are recorded absent. */
export async function recordAttendance(activityId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  const people = formData.getAll("person").filter((value): value is string => typeof value === "string" && validId(value));
  const present = new Set(formData.getAll("present").filter((value): value is string => typeof value === "string"));
  if (people.length === 0 || people.length > 500) return fail("invalid");
  return write(null, null, async (context) => {
    const rows = people.map((person_id) => ({ organization_id: context.organizationId, activity_id: activityId, person_id, present: present.has(person_id) }));
    const { error } = await context.supabase.from("ministry_attendance").upsert(rows, { onConflict: "activity_id,person_id" });
    if (error) return { error };
    const participants = rows.filter((row) => row.present).length;
    return context.supabase.from("ministry_activities").update({ participants }).eq("id", activityId).select("id").maybeSingle();
  });
}

// Tasks ------------------------------------------------------------------------

const taskSchema = z.object({
  title: required(160),
  description: text(2000),
  assignee_person_id: optionalUuid,
  due_on: optionalDate,
  priority: option(TASK_PRIORITIES).default("normal"),
  depends_on: optionalUuid,
  activity_id: optionalUuid,
});
export async function addTask(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(taskSchema, formData, (context, values) =>
    context.supabase.from("ministry_tasks").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle(),
  );
}
/** The leader closes a task (completion approval), sends it back, or cancels it. */
export async function setTaskStatus(taskId: string, status: "done" | "in_progress" | "cancelled"): Promise<ActionResult> {
  return idOnly(taskId, (context) => context.supabase.from("ministry_tasks").update({ status }).eq("id", taskId).select("id").maybeSingle());
}
const progressSchema = z.object({ progress: percent, ask: checked });
/** The person a task is given to reports how far it is, and may ask for it to be approved. */
export async function reportTaskProgress(taskId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(taskId)) return fail("invalid");
  return write(progressSchema, formData, (context, values) =>
    context.supabase.rpc("ministry_update_my_task", { p_task: taskId, p_progress: values.progress, p_ask_approval: values.ask }).then((result) => ({ ...result, data: result.error ? undefined : "ok" })),
  );
}
const commentSchema = z.object({ body: required(1000), link: z.string().trim().max(500, "tooLong").default("").pipe(z.string().regex(/^(https:\/\/\S+)?$/, "urlInvalid")).transform((value) => value || null) });
export async function addTaskComment(taskId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(taskId)) return fail("invalid");
  return write(commentSchema, formData, (context, values) =>
    context.supabase.from("ministry_task_comments").insert({ organization_id: context.organizationId, task_id: taskId, author: context.userId, ...values }).select("id").maybeSingle(),
  );
}

// Announcements ------------------------------------------------------------------

const announcementSchema = z.object({ title: required(160), body: required(2000), pinned: checked });
export async function addAnnouncement(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(announcementSchema, formData, (context, values) =>
    context.supabase.from("ministry_announcements").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle(),
  );
}
export async function removeAnnouncement(announcementId: string): Promise<ActionResult> {
  return idOnly(announcementId, (context) => context.supabase.from("ministry_announcements").delete().eq("id", announcementId).select("id").maybeSingle());
}

// Plan ---------------------------------------------------------------------------

const objectiveSchema = z.object({ year: z.coerce.number("optionInvalid").int().min(2020).max(2100), period: option(OBJECTIVE_PERIODS), title: required(200), expected_outcome: text(600), owner_person_id: optionalUuid });
export async function addObjective(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(objectiveSchema, formData, (context, values) =>
    context.supabase.from("ministry_objectives").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle(),
  );
}
const objectiveProgressSchema = z.object({ progress: percent, status: option(OBJECTIVE_STATUSES) });
export async function updateObjective(objectiveId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(objectiveId)) return fail("invalid");
  return write(objectiveProgressSchema, formData, (context, values) => context.supabase.from("ministry_objectives").update(values).eq("id", objectiveId).select("id").maybeSingle());
}

// Reports ------------------------------------------------------------------------

const reportSchema = z.object({
  period_kind: option(REPORT_PERIODS),
  day: date,
  activities: text(3000),
  participation: count,
  achievements: text(3000),
  challenges: text(3000),
  expenditure_usd: z.string().trim().default("").transform((value) => (value === "" ? null : Number(value.replace(/\s/g, "").replace(",", ".")))).pipe(z.number("amountInvalid").min(0, "amountInvalid").max(10_000_000, "amountInvalid").nullable()),
  recommendations: text(3000),
});
export async function draftReport(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(reportSchema, formData, (context, { day, ...values }) =>
    context.supabase.from("ministry_reports").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values, period_start: periodStart(values.period_kind, day) }).select("id").maybeSingle(),
  );
}
export async function submitReport(reportId: string): Promise<ActionResult> {
  return idOnly(reportId, (context) => context.supabase.from("ministry_reports").update({ status: "submitted" }).eq("id", reportId).select("id").maybeSingle());
}
export async function deleteDraftReport(reportId: string): Promise<ActionResult> {
  return idOnly(reportId, (context) => context.supabase.from("ministry_reports").delete().eq("id", reportId).eq("status", "draft").select("id").maybeSingle());
}
const ackSchema = z.object({ feedback: text(1000) });
export async function acknowledgeReport(reportId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(reportId)) return fail("invalid");
  return write(ackSchema, formData, (context, values) => context.supabase.from("ministry_reports").update({ status: "acknowledged", feedback: values.feedback }).eq("id", reportId).select("id").maybeSingle());
}

// Budget and money -----------------------------------------------------------------

export async function startBudget(ministryId: string, year: number): Promise<ActionResult> {
  if (!validId(ministryId) || !Number.isInteger(year) || year < 2020 || year > 2100) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("ministry_budgets").insert({ organization_id: context.organizationId, ministry_id: ministryId, year }).select("id").maybeSingle());
}
const lineSchema = z.object({ label: required(160), rubric: option(BUDGET_RUBRICS), amount_usd: amount });
export async function addBudgetLine(budgetId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(budgetId)) return fail("invalid");
  return write(lineSchema, formData, (context, values) =>
    context.supabase.from("ministry_budget_lines").insert({ organization_id: context.organizationId, budget_id: budgetId, ...values }).select("id").maybeSingle(),
  );
}
export async function removeBudgetLine(lineId: string): Promise<ActionResult> {
  return idOnly(lineId, (context) => context.supabase.from("ministry_budget_lines").delete().eq("id", lineId).select("id").maybeSingle());
}
export async function submitBudget(budgetId: string): Promise<ActionResult> {
  return idOnly(budgetId, (context) => context.supabase.from("ministry_budgets").update({ status: "submitted" }).eq("id", budgetId).select("id").maybeSingle());
}
const decisionSchema = z.object({ decision: option(["approved", "returned"] as const), note: text(500) });
/** Finance approves a ministry's budget or sends it back with a reason. */
export async function decideMinistryBudget(budgetId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(budgetId)) return fail("invalid");
  if (formData.get("decision") === "returned" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(decisionSchema, formData, (context, values) => context.supabase.rpc("fin_decide_ministry_budget", { p_budget: budgetId, p_decision: values.decision, p_note: values.note }));
}
const requestSchema = z.object({
  rubric: option(BUDGET_RUBRICS),
  subject: required(120),
  beneficiary: text(160),
  currency: option(["USD", "CDF"] as const),
  amount,
  due_on: optionalDate,
  justification: z.string().trim().min(10, "tooShort").max(2000, "tooLong"),
});
/** A ministry asks finance for money; the request then follows finance's own approval circuit. */
export async function requestFunds(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(requestSchema, formData, (context, values) =>
    context.supabase.rpc("ministry_submit_request", {
      p_ministry: ministryId,
      p_rubric: values.rubric,
      p_subject: values.subject,
      p_beneficiary: values.beneficiary,
      p_currency: values.currency,
      p_amount: values.amount,
      p_due_on: values.due_on,
      p_justification: values.justification,
    }),
  );
}

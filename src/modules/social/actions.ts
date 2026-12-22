"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { CASE_TYPES, CATEGORIES, CRITERIA_COUNT, EXIT_REASONS, HEADINGS, MANUAL_STATUSES, MODES, PARTNER_KINDS, PRIORITIES, REGISTERS } from "./model";
import { CASE_DETAILS, DETAIL_KEYS, REPORT_TEXTS } from "./schedule";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const number = (max: number) => z.string().trim().transform((value) => Number(value.replace(/\s/g, "").replace(",", "."))).pipe(z.number("amountInvalid").min(0, "amountInvalid").max(max, "amountInvalid"));
const positive = z.string().trim().transform((value) => Number(value.replace(/\s/g, "").replace(",", "."))).pipe(z.number("amountInvalid").positive("amountInvalid").max(100_000_000, "amountInvalid"));
const optionalAmount = z.string().trim().default("").transform((value) => (value === "" ? null : Number(value.replace(/\s/g, "").replace(",", ".")))).pipe(z.number("amountInvalid").positive("amountInvalid").max(100_000_000, "amountInvalid").nullable());
const smallInt = (min: number, max: number) => z.string().trim().default("").pipe(z.string().regex(/^\d{0,4}$/, "amountInvalid")).transform((value) => (value === "" ? null : Number(value))).pipe(z.number().int().min(min, "amountInvalid").max(max, "amountInvalid").nullable());
const checked = z.string().default("").transform((value) => value === "on" || value === "true");
const currency = option(["USD", "CDF"] as const);

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
type Run = { error: { code?: string; message?: string } | null; data?: unknown };
async function write<S extends z.ZodType>(schema: S | null, formData: FormData | null, run: (context: Context, values: z.infer<S>) => PromiseLike<Run>): Promise<ActionResult> {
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
/** For functions that return nothing: a success without data is still a success. */
const done = (result: Run): Run => (result.error ? result : { error: null, data: "ok" });

// Set-up -------------------------------------------------------------------------------

const setupSchema = z.object({ ministry_id: uuid, fund_account_id: optionalUuid });
export async function setupSocial(formData: FormData): Promise<ActionResult> {
  return write(setupSchema, formData, (context, values) =>
    context.supabase.rpc("social_setup", { p_organization_id: context.organizationId, p_ministry: values.ministry_id, p_account: values.fund_account_id }).then(done),
  );
}

export type SocialImportResult = { ok: true; added: Record<string, number> } | { ok: false; error: "invalid" | "notAllowed" | "failed" | "signedOut" | "notConnected" };
/** The tool's settings, budget years with their recurring needs, and partners. People and cases stay in the file. */
export async function importSocial(payload: string): Promise<SocialImportResult> {
  if (payload.length > 2_000_000) return { ok: false, error: "invalid" };
  let state: unknown;
  try {
    state = JSON.parse(payload);
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (!state || typeof state !== "object") return { ok: false, error: "invalid" };
  const context = await staffContext();
  if (!context.ok) return { ok: false, error: context.result.ok ? "failed" : context.result.error === "signedOut" ? "signedOut" : context.result.error === "notConnected" ? "notConnected" : "notAllowed" };
  const { data, error } = await context.supabase.rpc("social_import", { p_organization_id: context.organizationId, p_state: state as never });
  if (error) return { ok: false, error: error.code === "42501" ? "notAllowed" : "failed" };
  refresh();
  return { ok: true, added: (data ?? {}) as Record<string, number> };
}

const settingsSchema = z.object({
  threshold_usd: number(1_000_000),
  threshold_cdf: number(10_000_000_000),
  reserve_floor_usd: number(1_000_000),
  max_urgent: z.coerce.number("amountInvalid").int("amountInvalid").min(0, "amountInvalid").max(52, "amountInvalid"),
  member: number(1_000_000),
  spouse: number(1_000_000),
  parent: number(1_000_000),
  ...Object.fromEntries(HEADINGS.map((heading) => [`split_${heading}`, number(100)])),
});
export async function saveSocialSettings(formData: FormData): Promise<ActionResult> {
  return write(settingsSchema, formData, (context, values) => {
    const record = values as Record<string, number>;
    const split = Object.fromEntries(HEADINGS.map((heading) => [heading, record[`split_${heading}`]]));
    return context.supabase
      .rpc("social_save_settings", {
        p_organization_id: context.organizationId,
        p_threshold_usd: record.threshold_usd,
        p_threshold_cdf: record.threshold_cdf,
        p_reserve_floor_usd: record.reserve_floor_usd,
        p_max_urgent: record.max_urgent,
        p_bereavement: { member: record.member, spouse: record.spouse, parent: record.parent },
        p_split: split,
      })
      .then(done);
  });
}

// People and partners -------------------------------------------------------------------

const beneficiarySchema = z.object({
  full_name: required(160, 2),
  category: option(CATEGORIES).default("B"),
  team_member: checked,
  phone: text(40),
  place: text(200),
  household_size: smallInt(1, 60),
  birth_year: smallInt(1900, 2100),
  guardian: text(160),
  sex: z.enum(["", "F", "M"], "optionInvalid").default("").transform((value) => value || null),
  family: text(200),
  school: text(200),
  sponsor: text(160),
  facility: text(200),
  notes: text(2000),
});
export async function saveBeneficiary(beneficiaryId: string | null, formData: FormData): Promise<ActionResult> {
  if (beneficiaryId !== null && !validId(beneficiaryId)) return fail("invalid");
  return write(beneficiarySchema, formData, (context, values) =>
    beneficiaryId
      ? context.supabase.from("social_beneficiaries").update(values).eq("id", beneficiaryId).select("id").maybeSingle()
      : context.supabase.from("social_beneficiaries").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const partnerSchema = z.object({ name: required(160), kind: option(PARTNER_KINDS), contact: text(300), services: text(1000) });
export async function addPartner(formData: FormData): Promise<ActionResult> {
  return write(partnerSchema, formData, (context, values) => context.supabase.from("social_partners").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}

// Cases ---------------------------------------------------------------------------------

const caseSchema = z.object({
  beneficiary_id: optionalUuid,
  new_name: text(160),
  new_category: option(CATEGORIES).default("B"),
  type: option(CASE_TYPES),
  priority: option(PRIORITIES).default("P3"),
  summary: required(2000, 5),
  opened_on: date,
  new_phone: text(40),
  new_place: text(200),
  reported_by: text(160),
  ...Object.fromEntries(DETAIL_KEYS.map((key) => [key, text(200)])),
});
/** Only what belongs to this kind of request is kept. */
function detailsOf(type: string, values: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries((CASE_DETAILS[type] ?? []).map((key) => [key, values[key]]).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""));
}
/** A request for help, for a known beneficiary or a new one recorded on the way. */
export async function openCase(formData: FormData): Promise<ActionResult> {
  return write(caseSchema, formData, async (context, values) => {
    let beneficiary = values.beneficiary_id;
    if (!beneficiary) {
      if (!values.new_name || values.new_name.length < 2) return { error: { code: "23514", message: "beneficiary" } };
      const created = await context.supabase.from("social_beneficiaries").insert({ organization_id: context.organizationId, full_name: values.new_name, category: values.new_category, phone: values.new_phone, place: values.new_place }).select("id").maybeSingle();
      if (created.error || !created.data) return { error: created.error ?? { code: "42501" } };
      beneficiary = created.data.id;
    }
    return context.supabase
      .from("social_cases")
      .insert({ organization_id: context.organizationId, beneficiary_id: beneficiary, type: values.type, priority: values.priority, summary: values.summary, opened_on: values.opened_on, reported_by: values.reported_by, details: detailsOf(values.type, values as Record<string, unknown>) })
      .select("id")
      .maybeSingle();
  });
}
const summarySchema = z.object({ summary: required(2000, 5) });
export async function updateCaseSummary(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(summarySchema, formData, (context, values) => context.supabase.from("social_cases").update(values).eq("id", caseId).select("id").maybeSingle());
}
const prioritySchema = z.object({ priority: option(PRIORITIES) });
export async function qualifyCase(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(prioritySchema, formData, (context, values) => context.supabase.rpc("social_qualify", { p_case: caseId, p_priority: values.priority }).then(done));
}
const statusSchema = z.object({ status: option(MANUAL_STATUSES), note: text(1000), partner_id: optionalUuid });
export async function setCaseStatus(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(statusSchema, formData, (context, values) =>
    context.supabase.rpc("social_set_status", { p_case: caseId, p_status: values.status, p_note: values.note, p_partner: values.partner_id }).then(done),
  );
}
const assessmentSchema = z.object({
  ...Object.fromEntries(Array.from({ length: CRITERIA_COUNT }, (_, index) => [`c${index + 1}`, z.coerce.number("optionInvalid").int().min(0, "optionInvalid").max(3, "optionInvalid")])),
  visited_on: optionalDate,
  visitors: text(300),
  notes: text(2000),
});
export async function assessCase(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(assessmentSchema, formData, (context, values) => {
    const record = values as Record<string, unknown>;
    const scores = Array.from({ length: CRITERIA_COUNT }, (_, index) => Number(record[`c${index + 1}`]));
    return context.supabase
      .from("social_assessments")
      .insert({ organization_id: context.organizationId, case_id: caseId, scores, visited_on: record.visited_on as string | null, visitors: record.visitors as string | null, notes: record.notes as string | null })
      .select("id")
      .maybeSingle();
  });
}

// Aids ----------------------------------------------------------------------------------

const aidSchema = z.object({ kind: option(["cash", "in_kind"] as const), heading: option(HEADINGS), currency: currency.default("USD"), amount: optionalAmount, mode: option(MODES), description: required(600, 3) });
export async function proposeAid(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  if (formData.get("kind") === "cash" && !String(formData.get("amount") ?? "").trim()) return fail("invalid", { amount: "required" });
  return write(aidSchema, formData, (context, values) =>
    context.supabase.rpc("social_propose_aid", {
      p_case: caseId,
      p_kind: values.kind,
      p_heading: values.heading,
      p_currency: values.kind === "cash" ? values.currency : null,
      p_amount: values.kind === "cash" ? values.amount : null,
      p_mode: values.kind === "in_kind" ? "in_kind" : values.mode,
      p_description: values.description,
    }),
  );
}
const pastorSchema = z.object({ decision: option(["approve", "refuse"] as const), note: text(600) });
export async function pastorDecision(aidId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(aidId)) return fail("invalid");
  if (formData.get("decision") === "refuse" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(pastorSchema, formData, (context, values) => context.supabase.rpc("social_pastor_decision", { p_aid: aidId, p_approve: values.decision === "approve", p_note: values.note }));
}
const paySchema = z.object({ paid_on: date, mode: option(MODES), receipt: text(120) });
export async function payAid(aidId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(aidId)) return fail("invalid");
  return write(paySchema, formData, (context, values) => context.supabase.rpc("social_pay_aid", { p_aid: aidId, p_paid_on: values.paid_on, p_mode: values.mode, p_receipt: values.receipt }).then(done));
}
export async function cosignAid(aidId: string): Promise<ActionResult> {
  if (!validId(aidId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("social_cosign_aid", { p_aid: aidId }).then(done));
}
const cancelSchema = z.object({ note: required(600) });
export async function cancelAid(aidId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(aidId)) return fail("invalid");
  return write(cancelSchema, formData, (context, values) => context.supabase.rpc("social_cancel_aid", { p_aid: aidId, p_note: values.note }).then(done));
}
const disbursementSchema = z.object({
  recurring_id: optionalUuid,
  beneficiary_id: optionalUuid,
  heading: option(HEADINGS),
  currency,
  amount: positive,
  description: required(600, 3),
  mode: option(MODES),
  paid_on: date,
  receipt: text(120),
  due_on: optionalDate,
});
export async function recordDisbursement(formData: FormData): Promise<ActionResult> {
  return write(disbursementSchema, formData, (context, values) =>
    context.supabase.rpc("social_record_disbursement", {
      p_organization_id: context.organizationId,
      p_recurring: values.recurring_id,
      p_beneficiary: values.beneficiary_id,
      p_heading: values.heading,
      p_currency: values.currency,
      p_amount: values.amount,
      p_description: values.description,
      p_mode: values.mode,
      p_paid_on: values.paid_on,
      p_receipt: values.receipt,
      p_due_on: values.due_on,
    }),
  );
}
export async function refusePayment(aidId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(aidId)) return fail("invalid");
  return write(cancelSchema, formData, (context, values) => context.supabase.rpc("social_refuse_payment", { p_aid: aidId, p_note: values.note }).then(done));
}
export async function tickStep(caseId: string, step: number, label: string, tick: boolean): Promise<ActionResult> {
  if (!validId(caseId) || !Number.isInteger(step)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("social_tick_step", { p_case: caseId, p_step: step, p_label: label.slice(0, 200), p_done: tick }).then(done));
}

// Follow-up, registers, store -------------------------------------------------------------

const followupSchema = z.object({ due_on: date });
export async function addFollowup(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(followupSchema, formData, (context, values) => context.supabase.from("social_followups").insert({ organization_id: context.organizationId, case_id: caseId, due_on: values.due_on }).select("id").maybeSingle());
}
const followupDoneSchema = z.object({ note: required(1000) });
export async function completeFollowup(followupId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(followupId)) return fail("invalid");
  return write(followupDoneSchema, formData, (context, values) =>
    context.supabase.from("social_followups").update({ done_on: new Date().toISOString().slice(0, 10), note: values.note }).eq("id", followupId).select("id").maybeSingle(),
  );
}
const criteriaOf = (formData: FormData) => [...new Set(formData.getAll("criterion").map(Number).filter((value) => Number.isInteger(value) && value >= 0 && value < 10))].sort((a, b) => a - b);
const addMonths = (from: string, months: number) => {
  const [year, month, day] = from.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
};
const months = z.coerce.number("optionInvalid").int().min(1, "optionInvalid").max(24, "optionInvalid");
const registerSchema = z.object({ register: option(REGISTERS), beneficiary_id: optionalUuid, new_name: text(160), started_on: date, months, notes: required(1000, 5) });
/** Someone enters a category for a period, with at least one criterion met; the review falls at the end of the period. */
export async function addRegisterEntry(formData: FormData): Promise<ActionResult> {
  const criteria = criteriaOf(formData);
  if (criteria.length === 0) return fail("invalid", { criterion: "required" });
  return write(registerSchema, formData, async (context, { months: period, new_name, ...values }) => {
    let beneficiary = values.beneficiary_id;
    if (!beneficiary) {
      if (!new_name || new_name.length < 2) return { error: { code: "23514", message: "beneficiary" } };
      const created = await context.supabase.from("social_beneficiaries").insert({ organization_id: context.organizationId, full_name: new_name }).select("id").maybeSingle();
      if (created.error || !created.data) return { error: created.error ?? { code: "42501" } };
      beneficiary = created.data.id;
    }
    return context.supabase
      .from("social_register_entries")
      .insert({ organization_id: context.organizationId, ...values, beneficiary_id: beneficiary, review_on: addMonths(values.started_on, period), criteria })
      .select("id")
      .maybeSingle();
  });
}
const reviewSchema = z.object({ outcome: option(["keep", "leave"] as const), months, exit_reason: option(EXIT_REASONS), note: text(1000) });
export async function reviewRegisterEntry(entryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(entryId)) return fail("invalid");
  const criteria = criteriaOf(formData);
  if (formData.get("outcome") === "keep" && criteria.length === 0) return fail("invalid", { criterion: "required" });
  return write(reviewSchema, formData, (context, values) =>
    context.supabase
      .rpc("social_review_register", { p_entry: entryId, p_keep: values.outcome === "keep", p_months: values.months, p_criteria: criteria, p_reason: values.outcome === "leave" ? values.exit_reason : null, p_note: values.note })
      .then(done),
  );
}
export async function auditRegisters(month: string): Promise<ActionResult> {
  if (!/^\d{4}-\d{2}$/.test(month)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("social_audit_registers", { p_organization_id: context.organizationId, p_month: `${month}-01` }).then(done));
}

// On call, report, statement --------------------------------------------------------------

const oncallSchema = z.object({ name: text(160), phone: text(40) });
/** Names the on-call person of a week; an empty name clears the week. */
export async function saveOncall(week: string, formData: FormData): Promise<ActionResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return fail("invalid");
  return write(oncallSchema, formData, (context, values) =>
    values.name
      ? context.supabase.from("social_oncall").upsert({ organization_id: context.organizationId, week_start: week, name: values.name, phone: values.phone }, { onConflict: "organization_id,week_start" }).select("id").maybeSingle()
      : context.supabase.from("social_oncall").delete().eq("organization_id", context.organizationId).eq("week_start", week).then(done),
  );
}
const reportSchema = z.object(Object.fromEntries(REPORT_TEXTS.map((key) => [key, text(6000)])));
export async function saveSocialReport(year: number, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return fail("invalid");
  return write(reportSchema, formData, (context, values) =>
    context.supabase.from("social_reports").upsert({ organization_id: context.organizationId, year, texts: values as never }, { onConflict: "organization_id,year" }).select("id").maybeSingle(),
  );
}
const statementSchema = z.object({ counted_usd: number(1_000_000_000), counted_cdf: number(1_000_000_000_000) });
export async function signStatement(month: string, as: "treasurer" | "lead", formData: FormData): Promise<ActionResult> {
  if (!/^\d{4}-\d{2}$/.test(month)) return fail("invalid");
  if (as === "lead") return write(null, null, (context) => context.supabase.rpc("social_sign_statement", { p_organization_id: context.organizationId, p_month: `${month}-01`, p_as: "lead", p_usd: null, p_cdf: null }).then(done));
  return write(statementSchema, formData, (context, values) =>
    context.supabase.rpc("social_sign_statement", { p_organization_id: context.organizationId, p_month: `${month}-01`, p_as: "treasurer", p_usd: values.counted_usd, p_cdf: values.counted_cdf }).then(done),
  );
}
const itemSchema = z.object({ name: required(120), unit: required(30) });
export async function addStockItem(formData: FormData): Promise<ActionResult> {
  return write(itemSchema, formData, (context, values) => context.supabase.from("social_stock_items").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const moveSchema = z.object({
  item_id: uuid,
  direction: option(["in", "out"] as const),
  quantity: positive,
  moved_on: date,
  donor: text(160),
  beneficiary_id: optionalUuid,
  acknowledged: checked,
  expires_on: optionalDate,
  note: text(300),
});
export async function addStockMove(formData: FormData): Promise<ActionResult> {
  return write(moveSchema, formData, (context, values) =>
    context.supabase
      .from("social_stock_moves")
      .insert({
        organization_id: context.organizationId,
        ...values,
        donor: values.direction === "in" ? values.donor : null,
        expires_on: values.direction === "in" ? values.expires_on : null,
        beneficiary_id: values.direction === "out" ? values.beneficiary_id : null,
        acknowledged: values.direction === "out" && values.acknowledged,
      })
      .select("id")
      .maybeSingle(),
  );
}

// Budget ---------------------------------------------------------------------------------

const budgetSchema = z.object({ total_usd: number(100_000_000), source: text(300), ...Object.fromEntries(HEADINGS.map((heading) => [`env_${heading}`, number(100_000_000)])) });
export async function saveSocialBudget(year: number, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return fail("invalid");
  return write(budgetSchema, formData, (context, values) => {
    const record = values as Record<string, unknown>;
    const envelopes = Object.fromEntries(HEADINGS.map((heading) => [heading, Number(record[`env_${heading}`])]));
    return context.supabase
      .from("social_budgets")
      .upsert({ organization_id: context.organizationId, year, total_usd: Number(record.total_usd), envelopes, source: record.source as string | null }, { onConflict: "organization_id,year" })
      .select("id")
      .maybeSingle();
  });
}
const recurringSchema = z.object({ label: required(160), heading: option(HEADINGS), currency, amount: positive, day: z.coerce.number("optionInvalid").int().min(1, "optionInvalid").max(28, "optionInvalid") });
/** Adds a recurring need, or corrects one. */
export async function saveRecurring(year: number, recurringId: string | null, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || (recurringId !== null && !validId(recurringId))) return fail("invalid");
  const chosen = [...new Set(formData.getAll("month").map(Number).filter((month) => Number.isInteger(month) && month >= 1 && month <= 12))].sort((a, b) => a - b);
  if (chosen.length === 0) return fail("invalid", { month: "required" });
  const beneficiary_ids = [...new Set(formData.getAll("beneficiary").map(String).filter(validId))];
  return write(recurringSchema, formData, (context, values) =>
    recurringId
      ? context.supabase.from("social_recurring").update({ ...values, months: chosen, beneficiary_ids }).eq("id", recurringId).select("id").maybeSingle()
      : context.supabase.from("social_recurring").insert({ organization_id: context.organizationId, year, ...values, months: chosen, beneficiary_ids }).select("id").maybeSingle(),
  );
}
export async function removeRecurring(recurringId: string): Promise<ActionResult> {
  if (!validId(recurringId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("social_recurring").delete().eq("id", recurringId).select("id").maybeSingle());
}

"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { AGE_BANDS, CATEGORIES, CHANNELS, INTERACTION_KINDS, LANGUAGES, MANUAL_FOLLOW_UP, PERIODS, REFERRAL_TARGETS, REQUESTS } from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const count = (max: number) => z.string().trim().default("").pipe(z.string().regex(/^\d{0,7}$/, "amountInvalid")).transform((value) => (value === "" ? null : Number(value))).pipe(z.number().max(max, "amountInvalid").nullable());
const money = z.string().trim().default("").transform((value) => (value === "" ? null : Number(value.replace(/\s/g, "").replace(",", ".")))).pipe(z.number("amountInvalid").min(0, "amountInvalid").max(100_000_000, "amountInvalid").nullable());
const positive = z.string().trim().transform((value) => Number(value.replace(/\s/g, "").replace(",", "."))).pipe(z.number("amountInvalid").positive("amountInvalid").max(100_000_000, "amountInvalid"));
const checked = z.union([z.boolean(), z.string()]).default("").transform((value) => value === true || value === "on" || value === "true");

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
const done = (result: Run): Run => (result.error ? result : { error: null, data: "ok" });

// Strategy, plans, campaigns ------------------------------------------------------------------

const strategySchema = z.object({
  year: z.coerce.number("optionInvalid").int().min(2020).max(2100),
  title: required(160, 3),
  vision: text(3000),
  objectives: text(4000),
  target_reached: count(10_000_000),
  target_responses: count(1_000_000),
  target_followed: count(1_000_000),
  budget_usd: money,
});
export async function saveStrategy(strategyId: string | null, formData: FormData): Promise<ActionResult> {
  if (strategyId !== null && !validId(strategyId)) return fail("invalid");
  return write(strategySchema, formData, (context, values) =>
    strategyId
      ? context.supabase.from("evangelism_strategies").update(values).eq("id", strategyId).select("id").maybeSingle()
      : context.supabase.from("evangelism_strategies").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const planSchema = z.object({
  strategy_id: uuid,
  branch_id: optionalUuid,
  period: option(PERIODS),
  title: required(160, 3),
  objectives: text(3000),
  target_reached: count(10_000_000),
  target_responses: count(1_000_000),
  budget_usd: money,
});
export async function addPlan(formData: FormData): Promise<ActionResult> {
  return write(planSchema, formData, (context, values) => context.supabase.from("evangelism_plans").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const campaignSchema = z.object({
  title: required(160, 3),
  category: option(CATEGORIES),
  branch_id: uuid,
  plan_id: optionalUuid,
  starts_on: date,
  ends_on: date,
  theme: text(200),
  bible_refs: text(300),
  target_community: text(300),
  location: text(300),
  description: text(3000),
  budget_usd: money,
  logistics: text(2000),
  prayer_programme: text(2000),
  minors_involved: checked,
  safeguarding_note: text(2000),
});
export async function saveCampaign(campaignId: string | null, formData: FormData): Promise<ActionResult> {
  if (campaignId !== null && !validId(campaignId)) return fail("invalid");
  return write(campaignSchema, formData, (context, values) => {
    if (values.ends_on < values.starts_on) return Promise.resolve({ error: { code: "23514", message: "dates" } });
    return campaignId
      ? context.supabase.from("evangelism_campaigns").update(values).eq("id", campaignId).select("id").maybeSingle()
      : context.supabase.from("evangelism_campaigns").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
type Kind = "strategy" | "plan" | "campaign";
const isKind = (value: string): value is Kind => ["strategy", "plan", "campaign"].includes(value);
export async function submitForApproval(kind: string, id: string): Promise<ActionResult> {
  if (!isKind(kind) || !validId(id)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("evangelism_submit", { p_type: kind, p_id: id }).then(done));
}
const decisionSchema = z.object({ decision: option(["approved", "returned", "completed", "cancelled"] as const), note: text(1000) });
export async function decide(kind: string, id: string, formData: FormData): Promise<ActionResult> {
  if (!isKind(kind) || !validId(id)) return fail("invalid");
  if (formData.get("decision") !== "approved" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(decisionSchema, formData, (context, values) => context.supabase.rpc("evangelism_decide", { p_type: kind, p_id: id, p_decision: values.decision, p_note: values.note }).then(done));
}

// Campaign set-up ---------------------------------------------------------------------------

const locationSchema = z.object({ name: required(160), area: text(200), notes: text(1000) });
export async function addLocation(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(locationSchema, formData, (context, values) => context.supabase.from("campaign_locations").insert({ organization_id: context.organizationId, campaign_id: campaignId, ...values }).select("id").maybeSingle());
}
const assignmentSchema = z.object({ ministry_id: optionalUuid, person_id: optionalUuid, location_id: optionalUuid, on_date: optionalDate, responsibility: text(300), is_leader: checked });
export async function addAssignment(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(assignmentSchema, formData, (context, values) => {
    if (Boolean(values.ministry_id) === Boolean(values.person_id)) return Promise.resolve({ error: { code: "23514", message: "team or person" } });
    return context.supabase.from("evangelism_assignments").insert({ organization_id: context.organizationId, campaign_id: campaignId, ...values }).select("id").maybeSingle();
  });
}
export async function removeAssignment(assignmentId: string): Promise<ActionResult> {
  if (!validId(assignmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("evangelism_assignments").delete().eq("id", assignmentId).select("id").maybeSingle());
}
const reportSchema = z.object({ kind: option(["daily", "final"] as const), report_on: date, summary: required(4000, 5), challenges: text(2000), expenditure_usd: money });
export async function addCampaignReport(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(reportSchema, formData, (context, values) => context.supabase.from("campaign_reports").insert({ organization_id: context.organizationId, campaign_id: campaignId, ...values }).select("id").maybeSingle());
}
const requestSchema = z.object({ subject: required(120), beneficiary: text(160), currency: option(["USD", "CDF"] as const), amount: positive, due_on: optionalDate, justification: required(2000, 15) });
export async function requestCampaignFunds(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(requestSchema, formData, (context, values) =>
    context.supabase.rpc("evangelism_submit_request", { p_campaign: campaignId, p_subject: values.subject, p_beneficiary: values.beneficiary, p_currency: values.currency, p_amount: values.amount, p_due_on: values.due_on, p_justification: values.justification }),
  );
}

// Field: called by the offline queue with plain objects --------------------------------------

export type FieldResult = { ok: true } | { ok: false; error: "invalid" | "notAllowed" | "refused" | "signedOut" | "failed" };
const fieldFailure = (code?: string): FieldResult => ({ ok: false, error: code === "42501" ? "notAllowed" : code === "23514" ? "refused" : "failed" });
const activitySchema = z.object({
  campaign_id: uuid,
  client_ref: uuid,
  location_id: optionalUuid,
  activity_on: date,
  people_reached: count(1_000_000),
  prayers: count(1_000_000),
  info_requests: count(1_000_000),
  decisions: count(1_000_000),
  team_present: count(10_000),
  notes: text(2000),
  needs_pastor: checked,
});
export async function recordActivity(input: Record<string, unknown>): Promise<FieldResult> {
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const context = await staffContext();
  if (!context.ok) return { ok: false, error: "signedOut" };
  const values = parsed.data;
  const { error } = await context.supabase.from("outreach_activities").upsert(
    {
      organization_id: context.organizationId,
      ...values,
      people_reached: values.people_reached ?? 0,
      prayers: values.prayers ?? 0,
      info_requests: values.info_requests ?? 0,
      decisions: values.decisions ?? 0,
    },
    { onConflict: "organization_id,client_ref", ignoreDuplicates: true },
  );
  if (error) return fieldFailure(error.code);
  refresh();
  return { ok: true };
}
const responseSchema = z.object({
  campaign_id: uuid,
  branch_id: uuid,
  client_ref: uuid,
  responded_on: date,
  place: text(200),
  requests: z.array(option(REQUESTS)).min(1, "required"),
  full_name: text(160),
  phone: text(40),
  email: z.string().trim().max(200).default("").pipe(z.string().regex(/^([^\s@]+@[^\s@]+\.[^\s@]+)?$/, "emailInvalid")).transform((value) => value || null),
  channel: z.string().default("").transform((value) => ((CHANNELS as readonly string[]).includes(value) ? value : null)),
  language: z.string().default("").transform((value) => ((LANGUAGES as readonly string[]).includes(value) ? value : null)),
  age_band: option(AGE_BANDS).default("adult"),
  guardian_consent: checked,
  consent_follow_up: checked,
  prayer_request: text(1000),
});
export async function recordResponse(input: Record<string, unknown>): Promise<FieldResult> {
  const parsed = responseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const values = parsed.data;
  // Without consent, contact details are dropped here rather than refused: the person still counts.
  const keepContact = values.consent_follow_up && (values.age_band !== "minor" || values.guardian_consent);
  const context = await staffContext();
  if (!context.ok) return { ok: false, error: "signedOut" };
  const { error } = await context.supabase.from("gospel_responses").upsert(
    {
      organization_id: context.organizationId,
      ...values,
      phone: keepContact ? values.phone : null,
      email: keepContact ? values.email : null,
      channel: values.consent_follow_up ? values.channel : null,
      guardian_consent: values.age_band === "minor" && values.guardian_consent,
      reference: "pending",
    },
    { onConflict: "organization_id,client_ref", ignoreDuplicates: true },
  );
  if (error) return fieldFailure(error.code);
  refresh();
  return { ok: true };
}

// Follow-up ------------------------------------------------------------------------------

const assignSchema = z.object({ worker_person_id: uuid });
export async function assignWorker(responseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  return write(assignSchema, formData, (context, values) => context.supabase.rpc("evangelism_assign", { p_response: responseId, p_worker: values.worker_person_id }).then(done));
}
const followSchema = z.object({ status: option(MANUAL_FOLLOW_UP) });
export async function setFollowUp(responseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  return write(followSchema, formData, (context, values) => context.supabase.rpc("evangelism_set_followup", { p_response: responseId, p_status: values.status }).then(done));
}
export async function withdrawConsent(responseId: string): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("evangelism_withdraw", { p_response: responseId }).then(done));
}
const connectSchema = z.object({ branch_id: uuid });
export async function connectToChurch(responseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  return write(connectSchema, formData, (context, values) => context.supabase.rpc("evangelism_connect", { p_response: responseId, p_branch: values.branch_id }));
}
const interactionSchema = z.object({ kind: option(INTERACTION_KINDS), happened_on: date, outcome: required(300, 2), notes: text(2000), next_on: optionalDate });
export async function addInteraction(responseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  return write(interactionSchema, formData, (context, values) => context.supabase.from("follow_up_interactions").insert({ organization_id: context.organizationId, response_id: responseId, ...values }).select("id").maybeSingle());
}
const referralSchema = z.object({ target: option(REFERRAL_TARGETS), target_label: text(200), consent_confirmed: checked });
export async function addReferral(responseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  if (formData.get("consent_confirmed") !== "on") return fail("invalid", { consent_confirmed: "required" });
  return write(referralSchema, formData, (context, values) => context.supabase.from("discipleship_referrals").insert({ organization_id: context.organizationId, response_id: responseId, ...values }).select("id").maybeSingle());
}
const referralStatusSchema = z.object({ status: option(["started", "declined"] as const) });
export async function setReferral(referralId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(referralId)) return fail("invalid");
  return write(referralStatusSchema, formData, (context, values) => context.supabase.from("discipleship_referrals").update(values).eq("id", referralId).select("id").maybeSingle());
}

// Settings --------------------------------------------------------------------------------

const settingsSchema = z.object({ first_contact_days: z.coerce.number("amountInvalid").int().min(1, "amountInvalid").max(30, "amountInvalid"), retention_months: z.coerce.number("amountInvalid").int().min(3, "amountInvalid").max(120, "amountInvalid") });
export async function saveEvangelismSettings(formData: FormData): Promise<ActionResult> {
  return write(settingsSchema, formData, (context, values) =>
    context.supabase.rpc("evangelism_save_settings", { p_organization_id: context.organizationId, p_first_contact_days: values.first_contact_days, p_retention_months: values.retention_months }).then(done),
  );
}
export async function purgeOldResponses(): Promise<ActionResult> {
  return write(null, null, (context) => context.supabase.rpc("evangelism_purge", { p_organization_id: context.organizationId }).then(done));
}

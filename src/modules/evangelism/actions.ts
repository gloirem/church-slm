"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { STEPS } from "./timetable";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { AGE_BANDS, AGE_GROUPS, BUDGET_LINES, CATEGORIES, CHANNELS, FIELD_REQUESTS, INTERACTION_KINDS, LANGUAGES, MANUAL_FOLLOW_UP, MISSION_SCOPES, PARTICIPANT_ROLES, PARTNER_KINDS, PERIODS, PRAYER_CONFIDENTIALITY, REFERRAL_TARGETS, RESOURCE_KINDS, TEAM_ROLES } from "./model";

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
type Kind = "strategy" | "plan" | "campaign" | "mission";
const isKind = (value: string): value is Kind => ["strategy", "plan", "campaign", "mission"].includes(value);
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

const noteSchema = z.object({ note: required(1000) });
/** Puts off an approved outing, with the reason. */
export async function postponeCampaign(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(noteSchema, formData, (context, values) => context.supabase.rpc("evangelism_postpone", { p_campaign: campaignId, p_note: values.note }).then(done));
}
const datesSchema = z.object({ starts_on: date, ends_on: date });
export async function rescheduleCampaign(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  if (String(formData.get("ends_on") ?? "") < String(formData.get("starts_on") ?? "")) return fail("invalid", { ends_on: "endBeforeStart" });
  return write(datesSchema, formData, (context, values) => context.supabase.rpc("evangelism_reschedule", { p_campaign: campaignId, p_starts_on: values.starts_on, p_ends_on: values.ends_on }).then(done));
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
const requestSchema = z.object({ line: option(BUDGET_LINES).default("misc"), subject: required(120, 5), beneficiary: text(160), currency: option(["USD", "CDF"] as const), amount: positive, due_on: optionalDate, justification: required(600, 15) });
export async function requestCampaignFunds(campaignId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(requestSchema, formData, (context, values) =>
    context.supabase.rpc("evangelism_submit_request", { p_campaign: campaignId, p_subject: values.subject, p_beneficiary: values.beneficiary, p_currency: values.currency, p_amount: values.amount, p_due_on: values.due_on, p_justification: values.justification, p_line: values.line }),
  );
}
/** A need of the department itself, without an outing. */
export async function requestFunds(formData: FormData): Promise<ActionResult> {
  return write(requestSchema.extend({ branch_id: uuid }), formData, (context, values) =>
    context.supabase.rpc("evangelism_request_funds", { p_branch: values.branch_id, p_line: values.line, p_subject: values.subject, p_beneficiary: values.beneficiary, p_currency: values.currency, p_amount: values.amount, p_due_on: values.due_on, p_justification: values.justification }),
  );
}
const budgetSchema = z.object(Object.fromEntries(BUDGET_LINES.map((line) => [line, money])));
export async function saveBudget(year: number, formData: FormData): Promise<ActionResult> {
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return fail("invalid");
  return write(budgetSchema, formData, (context, values) =>
    context.supabase.from("evangelism_budget_lines").upsert(BUDGET_LINES.map((line) => ({ organization_id: context.organizationId, year, line, planned_usd: (values as Record<string, number | null>)[line] ?? 0 })), { onConflict: "organization_id,year,line" }).then(done),
  );
}

// Team ---------------------------------------------------------------------------------------

const teamSchema = z.object({ branch_id: uuid, person_id: optionalUuid, name: text(160), role: option(TEAM_ROLES), phone: text(40), active: checked });
export async function saveTeamMember(memberId: string | null, formData: FormData): Promise<ActionResult> {
  if (memberId !== null && !validId(memberId)) return fail("invalid");
  return write(teamSchema, formData, async (context, values) => {
    let name = values.name;
    if (values.person_id) {
      const { data } = await context.supabase.rpc("evangelism_person_names", { p_organization_id: context.organizationId, p_ids: [values.person_id] });
      name = data?.[0]?.name ?? name;
    }
    if (!name || name.length < 2) return { error: { code: "23514", message: "name" } };
    const row = { branch_id: values.branch_id, person_id: values.person_id, name, role: values.role, phone: values.phone, active: values.active };
    return memberId
      ? context.supabase.from("evangelism_team").update(row).eq("id", memberId).select("id").maybeSingle()
      : context.supabase.from("evangelism_team").insert({ organization_id: context.organizationId, ...row }).select("id").maybeSingle();
  });
}
export async function removeTeamMember(memberId: string): Promise<ActionResult> {
  if (!validId(memberId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("evangelism_team").delete().eq("id", memberId).select("id").maybeSingle());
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
  reconciliations: count(1_000_000),
  tracts: count(1_000_000),
  bibles: count(1_000_000),
  testimony: text(4000),
  cost: money,
  cost_currency: option(["USD", "CDF"] as const).default("USD"),
});
export async function recordActivity(input: Record<string, unknown>): Promise<FieldResult> {
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const context = await staffContext();
  if (!context.ok) return { ok: false, error: "signedOut" };
  const values = parsed.data;
  if ((values.decisions ?? 0) > (values.people_reached ?? 0)) return { ok: false, error: "refused" };
  const { error } = await context.supabase.from("outreach_activities").upsert(
    {
      organization_id: context.organizationId,
      ...values,
      people_reached: values.people_reached ?? 0,
      prayers: values.prayers ?? 0,
      info_requests: values.info_requests ?? 0,
      decisions: values.decisions ?? 0,
      reconciliations: values.reconciliations ?? 0,
      tracts: values.tracts ?? 0,
      bibles: values.bibles ?? 0,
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
  requests: z.array(option(FIELD_REQUESTS)).min(1, "required"),
  full_name: text(160),
  phone: text(40),
  email: z.string().trim().max(200).default("").pipe(z.string().regex(/^([^\s@]+@[^\s@]+\.[^\s@]+)?$/, "emailInvalid")).transform((value) => value || null),
  channel: z.string().default("").transform((value) => ((CHANNELS as readonly string[]).includes(value) ? value : null)),
  language: z.string().default("").transform((value) => ((LANGUAGES as readonly string[]).includes(value) ? value : null)),
  age_band: option(AGE_BANDS).default("adult"),
  guardian_consent: checked,
  consent_follow_up: checked,
  prayer_request: text(1000),
  needs: text(1000),
  sex: z.string().default("").transform((value) => (value === "F" || value === "M" ? value : null)),
  age_group: z.string().default("").transform((value) => ((AGE_GROUPS as readonly string[]).includes(value) ? value : null)),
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

/** Ticks a step of the timetable with its date; an empty date clears it. */
export async function setStep(responseId: string, step: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId) || !STEPS.some((row) => row.step === step)) return fail("invalid");
  return write(z.object({ done_on: optionalDate }), formData, (context, values) => context.supabase.rpc("evangelism_step", { p_response: responseId, p_step: step, p_done_on: values.done_on }).then(done));
}
const needsSchema = z.object({ needs: text(1000) });
export async function saveNeeds(responseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(responseId)) return fail("invalid");
  return write(needsSchema, formData, (context, values) => context.supabase.from("gospel_responses").update(values).eq("id", responseId).select("id").maybeSingle());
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

// Missions ------------------------------------------------------------------------------------

const missionSchema = z.object({
  title: required(160, 3),
  scope: option(MISSION_SCOPES),
  branch_id: uuid,
  destination: required(300, 2),
  host_partner_id: optionalUuid,
  starts_on: date,
  ends_on: date,
  purpose: text(3000),
  activities_plan: text(3000),
  travel: text(2000),
  accommodation: text(2000),
  equipment: text(2000),
  emergency_plan: text(2000),
  budget_usd: money,
  leader_person_id: optionalUuid,
  minors_involved: checked,
  safeguarding_note: text(2000),
});
export async function saveMission(missionId: string | null, formData: FormData): Promise<ActionResult> {
  if (missionId !== null && !validId(missionId)) return fail("invalid");
  return write(missionSchema, formData, (context, values) => {
    if (values.ends_on < values.starts_on) return Promise.resolve({ error: { code: "23514", message: "dates" } });
    return missionId
      ? context.supabase.from("mission_projects").update(values).eq("id", missionId).select("id").maybeSingle()
      : context.supabase.from("mission_projects").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
const partnerSchema = z.object({ name: required(160, 2), kind: option(PARTNER_KINDS), city: text(120), country: text(120), contact_name: text(160), phone: text(40), email: text(200), notes: text(2000) });
export async function addPartner(formData: FormData): Promise<ActionResult> {
  return write(partnerSchema, formData, (context, values) => context.supabase.from("mission_partners").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const participantSchema = z
  .object({
    person_id: uuid,
    role: option(PARTICIPANT_ROLES),
    is_minor: checked,
    guardian_consent: checked,
    guardian_name: text(160),
    safeguarding_checked: checked,
    emergency_contact: text(200),
  })
  .refine((values) => !values.is_minor || (values.guardian_consent && values.guardian_name), { path: ["guardian_name"], message: "required" })
  .refine((values) => !(values.is_minor && values.safeguarding_checked), { path: ["safeguarding_checked"], message: "optionInvalid" });
export async function addParticipant(missionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(missionId)) return fail("invalid");
  return write(participantSchema, formData, (context, values) => context.supabase.from("mission_participants").insert({ organization_id: context.organizationId, mission_id: missionId, ...values }).select("id").maybeSingle());
}
const participantFlagSchema = z.object({ flag: option(["confirmed", "safeguarding_checked"] as const), value: checked });
export async function setParticipantFlag(participantId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(participantId)) return fail("invalid");
  return write(participantFlagSchema, formData, (context, values) =>
    context.supabase.from("mission_participants").update(values.flag === "confirmed" ? { confirmed: values.value } : { safeguarding_checked: values.value }).eq("id", participantId).select("id").maybeSingle(),
  );
}
export async function removeParticipant(participantId: string): Promise<ActionResult> {
  if (!validId(participantId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("mission_participants").delete().eq("id", participantId).select("id").maybeSingle());
}
const missionReportSchema = z.object({ kind: option(["field", "final"] as const), report_on: date, summary: required(4000, 5), people_reached: count(1_000_000), challenges: text(2000), expenditure_usd: money });
export async function addMissionReport(missionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(missionId)) return fail("invalid");
  return write(missionReportSchema, formData, (context, values) => context.supabase.from("mission_reports").insert({ organization_id: context.organizationId, mission_id: missionId, ...values }).select("id").maybeSingle());
}
export async function requestMissionFunds(missionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(missionId)) return fail("invalid");
  return write(requestSchema, formData, (context, values) =>
    context.supabase.rpc("mission_submit_request", { p_mission: missionId, p_subject: values.subject, p_beneficiary: values.beneficiary, p_currency: values.currency, p_amount: values.amount, p_due_on: values.due_on, p_justification: values.justification }),
  );
}

// Prayer --------------------------------------------------------------------------------------

const prayerCampaignSchema = z.object({
  title: required(160, 3),
  branch_id: optionalUuid,
  campaign_id: optionalUuid,
  mission_id: optionalUuid,
  team_ministry_id: optionalUuid,
  starts_on: date,
  ends_on: date,
  schedule: text(500),
  meeting_place: text(300),
  prayer_points: text(4000),
});
export async function savePrayerCampaign(prayerId: string | null, formData: FormData): Promise<ActionResult> {
  if (prayerId !== null && !validId(prayerId)) return fail("invalid");
  return write(prayerCampaignSchema, formData, (context, values) => {
    if (values.ends_on < values.starts_on) return Promise.resolve({ error: { code: "23514", message: "dates" } });
    return prayerId
      ? context.supabase.from("prayer_campaigns").update(values).eq("id", prayerId).select("id").maybeSingle()
      : context.supabase.from("prayer_campaigns").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
export async function setPrayerCampaignStatus(prayerId: string, status: "open" | "closed"): Promise<ActionResult> {
  if (!validId(prayerId) || !["open", "closed"].includes(status)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("prayer_campaigns").update({ status }).eq("id", prayerId).select("id").maybeSingle());
}
const commitmentSchema = z.object({ slot_on: date, slot_label: z.string().trim().max(40, "tooLong").default("") });
export async function commitToPray(prayerId: string, personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(prayerId) || !validId(personId)) return fail("invalid");
  return write(commitmentSchema, formData, (context, values) =>
    context.supabase.from("prayer_commitments").insert({ organization_id: context.organizationId, prayer_campaign_id: prayerId, person_id: personId, ...values }).select("id").maybeSingle(),
  );
}
export async function markPrayed(commitmentId: string): Promise<ActionResult> {
  if (!validId(commitmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("prayer_commitments").update({ prayed: true }).eq("id", commitmentId).select("id").maybeSingle());
}
export async function removeCommitment(commitmentId: string): Promise<ActionResult> {
  if (!validId(commitmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("prayer_commitments").delete().eq("id", commitmentId).select("id").maybeSingle());
}
const prayerRequestSchema = z.object({ title: required(160), description: text(4000), confidentiality: option(PRAYER_CONFIDENTIALITY) });
/** A voluntary prayer request: it goes to pastoral care under its own privacy rules, naming the campaign. */
export async function sendPrayerRequest(prayerId: string, personId: string, branchId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(prayerId) || !validId(personId) || !validId(branchId)) return fail("invalid");
  return write(prayerRequestSchema, formData, (context, values) =>
    context.supabase.from("prayer_requests").insert({ organization_id: context.organizationId, branch_id: branchId, person_id: personId, prayer_campaign_id: prayerId, ...values }).select("id").maybeSingle(),
  );
}

// Digital -------------------------------------------------------------------------------------

const resourceSchema = z.object({
  title: required(160, 2),
  kind: option(RESOURCE_KINDS),
  language: z.union([option(LANGUAGES), z.literal("")]).default("").transform((value) => value || null),
  url: z.string().trim().max(600, "tooLong").regex(/^https:\/\/\S{4,}$/, "urlInvalid"),
  description: text(1000),
  campaign_id: optionalUuid,
});
export async function addResource(formData: FormData): Promise<ActionResult> {
  return write(resourceSchema, formData, (context, values) => context.supabase.from("evangelism_resources").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
export async function setResourceActive(resourceId: string, active: boolean): Promise<ActionResult> {
  if (!validId(resourceId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("evangelism_resources").update({ active }).eq("id", resourceId).select("id").maybeSingle());
}
export async function setOnlineForm(campaignId: string, open: boolean): Promise<ActionResult> {
  if (!validId(campaignId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("evangelism_set_online_form", { p_campaign: campaignId, p_open: open }).then(done));
}

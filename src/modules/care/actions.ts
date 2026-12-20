"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { getRequestChurch } from "@/lib/tenant/request";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { zonedInstant } from "@/modules/operations/model";
import { APPOINTMENT_MODES, CASE_CATEGORIES, CASE_STATUSES, CLASSIFICATIONS, CONFIDENTIALITY, FOLLOW_UPS, NOTE_KINDS, PRAYER_CATEGORIES, PRAYER_STATUSES } from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");
const day = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
/** Runs one write under the user's own rights; the database decides. */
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
  refresh();
  return { ok: true, id: typeof data === "string" ? data : "ok" };
}

const prayerSchema = z.object({
  person_id: uuid,
  title: required(160),
  description: text(4000),
  category: option(PRAYER_CATEGORIES),
  confidentiality: option(CONFIDENTIALITY),
  preferred_follow_up: option(FOLLOW_UPS),
});
/** A prayer request, by the member for themself or by pastoral staff for a person. The database fixes the branch and the status. */
export async function submitPrayerRequest(formData: FormData): Promise<ActionResult> {
  return write(prayerSchema, formData, async (context, values) => {
    const { data: person } = await context.supabase.from("persons").select("primary_branch_id").eq("id", values.person_id).maybeSingle();
    if (!person) return { error: { code: "42501" } };
    return context.supabase.from("prayer_requests").insert({ organization_id: context.organizationId, branch_id: person.primary_branch_id, ...values }).select("id").maybeSingle();
  });
}

const prayerUpdate = z.object({ status: option(PRAYER_STATUSES), follow_up_on: day, outcome_note: text(2000) });
export async function updatePrayerRequest(requestId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  return write(prayerUpdate, formData, (context, values) => context.supabase.from("prayer_requests").update(values).eq("id", requestId).select("id").maybeSingle());
}
export async function withdrawPrayerRequest(requestId: string): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("prayer_requests").update({ status: "closed" }).eq("id", requestId).select("id").maybeSingle());
}
const assignSchema = z.object({ profile_id: uuid });
export async function assignPrayerRequest(requestId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  return write(assignSchema, formData, (context, values) => context.supabase.rpc("assign_prayer_request", { p_request_id: requestId, p_profile_id: values.profile_id }));
}

const caseSchema = z.object({ person_id: uuid, category: option(CASE_CATEGORIES), classification: option(CLASSIFICATIONS), summary: text(300), prayer_request_id: z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid") });
export async function openCase(formData: FormData): Promise<ActionResult> {
  return write(caseSchema, formData, (context, values) =>
    context.supabase.rpc("open_pastoral_case", {
      p_person_id: values.person_id,
      p_category: values.category,
      p_classification: values.classification,
      p_summary: values.summary ?? undefined,
      p_prayer_request_id: values.prayer_request_id || undefined,
    }));
}
const noteSchema = z.object({ kind: option(NOTE_KINDS), body: required(8000) });
export async function addCaseNote(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(noteSchema, formData, (context, values) => context.supabase.rpc("add_case_note", { p_case_id: caseId, p_kind: values.kind, p_body: values.body }));
}
const caseUpdate = z.object({ status: option(CASE_STATUSES), next_follow_up_on: day, summary: text(300) });
export async function updateCase(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(caseUpdate, formData, (context, values) =>
    context.supabase.rpc("update_pastoral_case", { p_case_id: caseId, p_status: values.status, p_next_follow_up_on: values.next_follow_up_on ?? undefined, p_summary: values.summary ?? undefined }));
}
export async function setCaseAccess(caseId: string, grant: boolean, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(assignSchema, formData, (context, values) => context.supabase.rpc("set_case_access", { p_case_id: caseId, p_profile_id: values.profile_id, p_grant: grant }));
}
const reassignSchema = z.object({ profile_id: uuid, reason: z.string().trim().min(5, "required").max(300, "tooLong") });
export async function reassignCase(caseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(caseId)) return fail("invalid");
  return write(reassignSchema, formData, (context, values) => context.supabase.rpc("reassign_pastoral_case", { p_case_id: caseId, p_new_lead: values.profile_id, p_reason: values.reason }));
}

const requestSchema = z.object({ person_id: uuid, mode: option(APPOINTMENT_MODES), topic: text(200), preferred_times: text(300) });
/** A member's request: no time is binding until a counsellor confirms one. */
export async function requestAppointment(formData: FormData): Promise<ActionResult> {
  return write(requestSchema, formData, async (context, values) => {
    const { data: person } = await context.supabase.from("persons").select("primary_branch_id").eq("id", values.person_id).maybeSingle();
    if (!person) return { error: { code: "42501" } };
    return context.supabase.from("counseling_appointments").insert({ organization_id: context.organizationId, branch_id: person.primary_branch_id, ...values }).select("id").maybeSingle();
  });
}
const clock = z.string().regex(/^\d{2}:\d{2}$/, "timeInvalid");
const confirmSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"),
  from: clock,
  to: clock,
  mode: option(APPOINTMENT_MODES),
  location: text(200),
  meeting_link: z.string().trim().max(500, "tooLong").default("").refine((value) => value === "" || /^https:\/\/\S+$/.test(value), "urlInvalid").transform((value) => value || null),
});
/** The counsellor takes a request (or moves an appointment of theirs) and fixes the time, in the church's own clock. */
export async function confirmAppointment(appointmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(appointmentId)) return fail("invalid");
  const church = await getRequestChurch();
  return write(confirmSchema, formData, async (context, values) => {
    const starts_at = church ? zonedInstant(values.date, values.from, church.timeZone) : null;
    const ends_at = church ? zonedInstant(values.date, values.to, church.timeZone) : null;
    if (!starts_at || !ends_at || ends_at <= starts_at) return { error: { code: "23514" } };
    return context.supabase
      .from("counseling_appointments")
      .update({ status: "confirmed", counselor_profile_id: context.userId, starts_at, ends_at, mode: values.mode, location: values.location, meeting_link: values.meeting_link })
      .eq("id", appointmentId)
      .select("id")
      .maybeSingle();
  });
}
const cancelSchema = z.object({ cancel_reason: text(300) });
export async function setAppointmentStatus(appointmentId: string, status: "cancelled" | "completed" | "missed", formData: FormData): Promise<ActionResult> {
  if (!validId(appointmentId)) return fail("invalid");
  return write(cancelSchema, formData, (context, values) =>
    context.supabase.from("counseling_appointments").update(status === "cancelled" ? { status, cancel_reason: values.cancel_reason } : { status }).eq("id", appointmentId).select("id").maybeSingle());
}
const apptNote = z.object({ body: required(8000) });
export async function addAppointmentNote(appointmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(appointmentId)) return fail("invalid");
  return write(apptNote, formData, (context, values) =>
    context.supabase.from("counseling_appointment_notes").insert({ organization_id: context.organizationId, appointment_id: appointmentId, body: values.body }).select("id").maybeSingle());
}
const availabilitySchema = z.object({ branch_id: uuid, weekday: z.string().regex(/^[0-6]$/, "optionInvalid").transform(Number), starts: clock, ends: clock, mode: z.enum(["in_person", "online", "both"], "optionInvalid") });
export async function addAvailability(formData: FormData): Promise<ActionResult> {
  return write(availabilitySchema, formData, (context, values) =>
    context.supabase.from("counselor_availability").insert({ organization_id: context.organizationId, profile_id: context.userId, ...values }).select("id").maybeSingle());
}
export async function removeAvailability(id: string): Promise<ActionResult> {
  if (!validId(id)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("counselor_availability").delete().eq("id", id).select("id").maybeSingle());
}

// ---------------------------------------------------------------------------
// Increments B and C: discipleship, small groups, referrals, reminders, rules
// ---------------------------------------------------------------------------
const whole = (max: number) => z.string().trim().default("").pipe(z.string().regex(/^\d{0,4}$/, "numberInvalid")).transform((value) => (value === "" ? null : Math.min(Number(value), max)));
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);

const pathwaySchema = z.object({ name: required(120), description: text(600) });
export async function createPathway(formData: FormData): Promise<ActionResult> {
  return write(pathwaySchema, formData, (context, values) => context.supabase.from("discipleship_pathways").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const stageSchema = z.object({ title: required(160), objectives: text(1000), activities: text(1000), sort_order: whole(9999) });
export async function addStage(pathwayId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(pathwayId)) return fail("invalid");
  return write(stageSchema, formData, async (context, values) => {
    const last = await context.supabase.from("pathway_stages").select("sort_order").eq("pathway_id", pathwayId).order("sort_order", { ascending: false }).limit(1);
    return context.supabase
      .from("pathway_stages")
      .insert({ organization_id: context.organizationId, pathway_id: pathwayId, title: values.title, objectives: values.objectives, activities: values.activities, sort_order: values.sort_order || Math.min((last.data?.[0]?.sort_order ?? 0) + 10, 9999) })
      .select("id")
      .maybeSingle();
  });
}
const enrollSchema = z.object({ pathway_id: uuid, person_id: uuid, mentor_person_id: optionalUuid });
export async function enrollPerson(formData: FormData): Promise<ActionResult> {
  return write(enrollSchema, formData, async (context, values) => {
    const { data: person } = await context.supabase.from("persons").select("primary_branch_id").eq("id", values.person_id).maybeSingle();
    if (!person) return { error: { code: "42501" } };
    return context.supabase.from("pathway_enrollments").insert({ organization_id: context.organizationId, branch_id: person.primary_branch_id, ...values }).select("id").maybeSingle();
  });
}
const enrollmentUpdate = z.object({ status: z.enum(["active", "paused", "withdrawn"], "optionInvalid"), mentor_person_id: optionalUuid });
export async function updateEnrollment(enrollmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(enrollmentId)) return fail("invalid");
  return write(enrollmentUpdate, formData, (context, values) => context.supabase.from("pathway_enrollments").update(values).eq("id", enrollmentId).select("id").maybeSingle());
}
/** A mentor (or discipleship staff) records a stage, or takes it back. The last stage completes the pathway. */
export async function setStageDone(enrollmentId: string, stageId: string, done: boolean): Promise<ActionResult> {
  if (!validId(enrollmentId) || !validId(stageId)) return fail("invalid");
  return write(null, null, (context) =>
    done
      ? context.supabase.from("stage_completions").insert({ organization_id: context.organizationId, enrollment_id: enrollmentId, stage_id: stageId }).select("id").maybeSingle()
      : context.supabase.from("stage_completions").delete().eq("enrollment_id", enrollmentId).eq("stage_id", stageId).select("id").maybeSingle());
}

const groupSchema = z.object({ branch_id: uuid, name: required(120), leader_person_id: optionalUuid, meeting_day: text(120), place: text(160) });
export async function createGroup(formData: FormData): Promise<ActionResult> {
  return write(groupSchema, formData, (context, values) => context.supabase.from("small_groups").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const leaderSchema = z.object({ leader_person_id: optionalUuid });
export async function setGroupLeader(groupId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(groupId)) return fail("invalid");
  return write(leaderSchema, formData, (context, values) => context.supabase.from("small_groups").update(values).eq("id", groupId).select("id").maybeSingle());
}
const memberSchema = z.object({ person_id: uuid });
export async function addGroupMember(groupId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(groupId)) return fail("invalid");
  return write(memberSchema, formData, (context, values) => context.supabase.from("small_group_members").insert({ organization_id: context.organizationId, group_id: groupId, person_id: values.person_id }).select("id").maybeSingle());
}
export async function removeGroupMember(membershipId: string): Promise<ActionResult> {
  if (!validId(membershipId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("small_group_members").update({ left_on: new Date().toISOString().slice(0, 10) }).eq("id", membershipId).select("id").maybeSingle());
}

const meetingSchema = z.object({ held_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"), topic: text(200) });
export async function scheduleMeeting(groupId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(groupId)) return fail("invalid");
  return write(meetingSchema, formData, (context, values) => context.supabase.from("small_group_meetings").insert({ organization_id: context.organizationId, group_id: groupId, ...values }).select("id").maybeSingle());
}
/** Saves a meeting's general notes and who took part (the ticked people replace the previous list). */
export async function recordMeeting(meetingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  const present = [...new Set(formData.getAll("present").filter((value): value is string => typeof value === "string" && validId(value)))].slice(0, 200);
  const notes = formData.get("notes");
  const cleaned = typeof notes === "string" ? notes.trim().slice(0, 2000) : "";
  const context = await staffContext();
  if (!context.ok) return context.result;
  const updated = await context.supabase.from("small_group_meetings").update({ notes: cleaned || null }).eq("id", meetingId).select("id").maybeSingle();
  if (updated.error) return failure(updated.error);
  if (!updated.data) return fail("notAllowed");
  const existing = await context.supabase.from("small_group_attendance").select("person_id").eq("meeting_id", meetingId);
  if (existing.error) return failure(existing.error);
  const had = new Set((existing.data ?? []).map((row) => row.person_id));
  const add = present.filter((id) => !had.has(id));
  const remove = [...had].filter((id) => !present.includes(id));
  if (add.length > 0) {
    const { error } = await context.supabase.from("small_group_attendance").insert(add.map((person_id) => ({ organization_id: context.organizationId, meeting_id: meetingId, person_id })));
    if (error) return failure(error);
  }
  if (remove.length > 0) {
    const { error } = await context.supabase.from("small_group_attendance").delete().eq("meeting_id", meetingId).in("person_id", remove);
    if (error) return failure(error);
  }
  refresh();
  return { ok: true, id: meetingId };
}

const referralSchema = z.object({ group_id: uuid, person_id: uuid, kind: z.enum(["follow_up", "confidential"], "optionInvalid"), message: text(600) });
/** A group leader asks for a pastoral follow-up, or refers a confidential matter to the pastors. */
export async function raiseReferral(formData: FormData): Promise<ActionResult> {
  return write(referralSchema, formData, async (context, values) => {
    const { data: group } = await context.supabase.from("small_groups").select("branch_id").eq("id", values.group_id).maybeSingle();
    if (!group) return { error: { code: "42501" } };
    return context.supabase.from("pastoral_referrals").insert({ organization_id: context.organizationId, branch_id: group.branch_id, ...values }).select("id").maybeSingle();
  });
}
export async function setReferralStatus(referralId: string, status: "taken" | "closed"): Promise<ActionResult> {
  if (!validId(referralId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("pastoral_referrals").update({ status }).eq("id", referralId).select("id").maybeSingle());
}
export async function setReminderStatus(reminderId: string, status: "done" | "dismissed"): Promise<ActionResult> {
  if (!validId(reminderId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("care_reminders").update({ status }).eq("id", reminderId).select("id").maybeSingle());
}
const ruleSchema = z.object({ enabled: z.enum(["on", "off"], "optionInvalid"), days_after: z.string().regex(/^\d{1,2}$/, "numberInvalid").transform(Number) });
export async function saveRule(trigger: string, formData: FormData): Promise<ActionResult> {
  const known = ["new_member", "first_time_visitor", "prayer_request", "missed_appointment", "follow_up_deadline", "discipleship_milestone"];
  if (!known.includes(trigger)) return fail("invalid");
  return write(ruleSchema, formData, (context, values) =>
    context.supabase
      .from("care_rules")
      .upsert({ organization_id: context.organizationId, trigger, enabled: values.enabled === "on", days_after: Math.min(values.days_after, 90) }, { onConflict: "organization_id,trigger" })
      .select("id")
      .maybeSingle());
}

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

"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext, type Failure } from "@/modules/members/context";
import { getRequestChurch } from "@/lib/tenant/request";
import { ASSIGNMENT_STATUSES, CONDITIONS, ITEM_TYPES, RELEASE_OUTCOMES, RESOURCE_KINDS, SERVICE_ROLES, SERVICE_TYPES, TASK_CATEGORIES, zonedInstant, type ReleaseOutcome } from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");
const time = z.string().trim().default("").pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid")).transform((value) => value || null);
const day = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const whole = (max: number) =>
  z.string().trim().default("").pipe(z.string().regex(/^\d{0,6}$/, "numberInvalid")).transform((value) => (value === "" ? null : Math.min(Number(value), max)));
const option = <T extends string>(list: readonly T[]) => z.enum(list as unknown as [T, ...T[]], "optionInvalid");
const optionalOption = <T extends string>(list: readonly T[]) =>
  z.string().default("").refine((value) => value === "" || (list as readonly string[]).includes(value), "optionInvalid").transform((value) => (value || null) as T | null);

/** Runs a write under the user's own rights and turns the answer into the form's result. */
async function write(
  schema: z.ZodType | null,
  formData: FormData | null,
  run: (context: Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>, values: never) => PromiseLike<{ error: { code?: string; message?: string } | null; data?: unknown }>,
): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as never);
  if (error) return failure(error);
  if (data === null) return fail("notAllowed");
  refresh();
  return { ok: true, id: "ok" };
}

const detailsSchema = z.object({ service_type: optionalOption(SERVICE_TYPES), starts_at: time, ends_at: time, venue: text(160), leader_person_id: optionalUuid, expected_attendance: whole(100000) });
export async function updateServiceDetails(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  return write(detailsSchema, formData, (context, values: z.infer<typeof detailsSchema>) =>
    context.supabase.from("attendance_sessions").update(values).eq("id", sessionId).select("id").maybeSingle());
}

const itemSchema = z.object({ item_type: option(ITEM_TYPES), title: text(160), duration_minutes: whole(600), person_id: optionalUuid });
export async function addServiceItem(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  return write(itemSchema, formData, async (context, values: z.infer<typeof itemSchema>) => {
    const last = await context.supabase.from("service_items").select("sort_order").eq("session_id", sessionId).order("sort_order", { ascending: false }).limit(1);
    return context.supabase
      .from("service_items")
      .insert({ organization_id: context.organizationId, session_id: sessionId, sort_order: Math.min((last.data?.[0]?.sort_order ?? 0) + 10, 9999), ...values })
      .select("id")
      .maybeSingle();
  });
}
export async function removeServiceItem(itemId: string): Promise<ActionResult> {
  if (!validId(itemId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("service_items").delete().eq("id", itemId).select("id").maybeSingle());
}

const templateChoice = z.object({ template_id: uuid });
export async function applyTemplate(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  return write(templateChoice, formData, (context, values: z.infer<typeof templateChoice>) =>
    context.supabase.rpc("apply_service_template", { p_session_id: sessionId, p_template_id: values.template_id }));
}
const templateName = z.object({ name: required(120) });
/** Saves the programme and the roles of this service as a reusable template. */
export async function saveAsTemplate(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  return write(templateName, formData, async (context, values: z.infer<typeof templateName>) => {
    const [items, roles] = await Promise.all([
      context.supabase.from("service_items").select("item_type, title, duration_minutes").eq("session_id", sessionId).order("sort_order"),
      context.supabase.from("service_assignments").select("role").eq("session_id", sessionId),
    ]);
    return context.supabase
      .from("service_templates")
      .insert({
        organization_id: context.organizationId,
        name: values.name,
        items: (items.data ?? []).map((item) => ({ item_type: item.item_type, title: item.title ?? "", duration_minutes: item.duration_minutes === null ? "" : String(item.duration_minutes) })),
        roles: [...new Set((roles.data ?? []).map((row) => row.role))],
      })
      .select("id")
      .maybeSingle();
  });
}

const assignSchema = z.object({ role: option(SERVICE_ROLES), person_id: uuid });
export async function assignVolunteer(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  return write(assignSchema, formData, (context, values: z.infer<typeof assignSchema>) =>
    context.supabase.from("service_assignments").insert({ organization_id: context.organizationId, session_id: sessionId, ...values }).select("id").maybeSingle());
}
export async function removeAssignment(assignmentId: string): Promise<ActionResult> {
  if (!validId(assignmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("service_assignments").delete().eq("id", assignmentId).select("id").maybeSingle());
}
const answerSchema = z.object({ response_note: text(300) });
/** The volunteer's own answer; the database lets them change nothing else. */
export async function answerAssignment(assignmentId: string, status: (typeof ASSIGNMENT_STATUSES)[number], formData: FormData): Promise<ActionResult> {
  if (!validId(assignmentId) || status === "assigned" || !ASSIGNMENT_STATUSES.includes(status)) return fail("invalid");
  return write(answerSchema, formData, (context, values: z.infer<typeof answerSchema>) =>
    context.supabase.from("service_assignments").update({ status, ...values }).eq("id", assignmentId).select("id").maybeSingle());
}

const volunteerSchema = z.object({ person_id: uuid, skills: text(300), availability: text(300), max_per_month: whole(60) });
export async function saveVolunteer(formData: FormData): Promise<ActionResult> {
  return write(volunteerSchema, formData, (context, values: z.infer<typeof volunteerSchema>) =>
    context.supabase
      .from("volunteer_profiles")
      .upsert({ organization_id: context.organizationId, ...values, max_per_month: values.max_per_month || null }, { onConflict: "person_id" })
      .select("id")
      .maybeSingle());
}

export type CheckInResult = { ok: true; code: string } | Failure;
const checkInSchema = z.object({ child_person_id: uuid, dropped_by_name: text(160) });
/** Checks a child in and returns the pickup code, which is shown once. */
export async function checkInChild(sessionId: string, formData: FormData): Promise<CheckInResult> {
  if (!validId(sessionId)) return fail("invalid");
  const parsed = checkInSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("check_in_child", {
    p_session_id: sessionId,
    p_child_person_id: parsed.data.child_person_id,
    p_dropped_by_name: parsed.data.dropped_by_name ?? undefined,
  });
  if (error) return failure(error);
  if (!data?.[0]) return fail("failed");
  refresh();
  return { ok: true, code: data[0].pickup_code };
}

export type ReleaseResult = { ok: true; outcome: ReleaseOutcome } | Failure;
const releaseSchema = z.object({ relationship_id: uuid, code: text(12), override_reason: text(300) });
/** Asks the database to release a child. A refusal is an answer, not an error: it is shown and it is in the trail. */
export async function releaseChild(checkinId: string, formData: FormData): Promise<ReleaseResult> {
  if (!validId(checkinId)) return fail("invalid");
  const parsed = releaseSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("release_child", {
    p_checkin_id: checkinId,
    p_relationship_id: parsed.data.relationship_id,
    p_code: parsed.data.code ?? undefined,
    p_override_reason: parsed.data.override_reason ?? undefined,
  });
  if (error) return failure(error);
  const outcome = RELEASE_OUTCOMES.find((value) => value === data);
  if (!outcome) return fail("failed");
  refresh();
  return { ok: true, outcome };
}

const careSchema = z.object({ person_id: uuid, allergies: text(300), care_notes: text(600) });
export async function saveCareNotes(formData: FormData): Promise<ActionResult> {
  return write(careSchema, formData, (context, values: z.infer<typeof careSchema>) =>
    context.supabase.from("child_care_notes").upsert({ organization_id: context.organizationId, ...values }, { onConflict: "person_id" }).select("id").maybeSingle());
}
const incidentSchema = z.object({ child_person_id: uuid, description: z.string().trim().min(3, "required").max(1000, "tooLong"), action_taken: text(600) });
export async function reportIncident(formData: FormData): Promise<ActionResult> {
  return write(incidentSchema, formData, (context, values: z.infer<typeof incidentSchema>) =>
    context.supabase.from("child_incidents").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}

const resourceSchema = z.object({ branch_id: uuid, kind: option(RESOURCE_KINDS), name: required(120), owner_note: text(160), responsible_person_id: optionalUuid });
export async function createResource(formData: FormData): Promise<ActionResult> {
  return write(resourceSchema, formData, (context, values: z.infer<typeof resourceSchema>) =>
    context.supabase.from("resources").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const conditionSchema = z.object({ condition: option(CONDITIONS) });
export async function setResourceCondition(resourceId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(resourceId)) return fail("invalid");
  return write(conditionSchema, formData, (context, values: z.infer<typeof conditionSchema>) =>
    context.supabase.from("resources").update(values).eq("id", resourceId).select("id").maybeSingle());
}

const bookingSchema = z.object({
  resource_id: uuid,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"),
  from: z.string().regex(/^\d{2}:\d{2}$/, "timeInvalid"),
  to: z.string().regex(/^\d{2}:\d{2}$/, "timeInvalid"),
  purpose: required(200),
});
/** A booking request; times are those of the church's own clock. */
export async function requestBooking(formData: FormData): Promise<ActionResult> {
  const church = await getRequestChurch();
  return write(bookingSchema, formData, async (context, values: z.infer<typeof bookingSchema>) => {
    const starts_at = church ? zonedInstant(values.date, values.from, church.timeZone) : null;
    const ends_at = church ? zonedInstant(values.date, values.to, church.timeZone) : null;
    if (!starts_at || !ends_at || ends_at <= starts_at) return { error: { code: "23514", message: "end before start" } };
    return context.supabase
      .from("resource_bookings")
      .insert({ organization_id: context.organizationId, resource_id: values.resource_id, starts_at, ends_at, purpose: values.purpose })
      .select("id")
      .maybeSingle();
  });
}
const decisionSchema = z.object({ decision_note: text(300) });
export async function decideBooking(bookingId: string, status: "approved" | "rejected" | "cancelled", formData: FormData): Promise<ActionResult> {
  if (!validId(bookingId)) return fail("invalid");
  return write(decisionSchema, formData, (context, values: z.infer<typeof decisionSchema>) =>
    context.supabase.from("resource_bookings").update(status === "cancelled" ? { status } : { status, ...values }).eq("id", bookingId).select("id").maybeSingle());
}

const maintenanceSchema = z.object({ resource_id: uuid, description: required(300), due_on: day, done_on: day, condition_after: optionalOption(CONDITIONS) });
export async function addMaintenance(formData: FormData): Promise<ActionResult> {
  return write(maintenanceSchema, formData, (context, values: z.infer<typeof maintenanceSchema>) =>
    context.supabase.from("maintenance_records").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}

const taskSchema = z.object({ branch_id: uuid, category: option(TASK_CATEGORIES), title: required(160), details: text(600), assigned_person_id: optionalUuid, due_on: day });
export async function createTask(formData: FormData): Promise<ActionResult> {
  return write(taskSchema, formData, (context, values: z.infer<typeof taskSchema>) =>
    context.supabase.from("operational_tasks").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
export async function setTaskStatus(taskId: string, status: "open" | "done" | "cancelled"): Promise<ActionResult> {
  if (!validId(taskId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("operational_tasks").update({ status }).eq("id", taskId).select("id").maybeSingle());
}

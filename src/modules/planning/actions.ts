"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import { getRequestChurch } from "@/lib/tenant/request";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { fold } from "@/modules/interviews/people";
import { zonedInstant } from "@/modules/operations/model";
import { isCategory } from "@/modules/activities/model";
import { ENTRY_KINDS, INVITATION_STATUSES, SLOT_STATUSES, speakerNames, statusesFor } from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const clock = z.string().regex(/^\d{2}:\d{2}$/, "timeInvalid");
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");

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

const entrySchema = z.object({ owner: uuid, kind: option(ENTRY_KINDS), title: required(160), date, from: clock, to: clock, place: text(200), visibility: z.enum(["delegates", "private"], "optionInvalid").default("delegates") });
/** An entry in a pastor's calendar: by the pastor, or by a delegate allowed to book (never private then). */
export async function addCalendarEntry(formData: FormData): Promise<ActionResult> {
  const church = await getRequestChurch();
  return write(entrySchema, formData, async (context, values) => {
    const starts_at = church ? zonedInstant(values.date, values.from, church.timeZone) : null;
    const ends_at = church ? zonedInstant(values.date, values.to, church.timeZone) : null;
    if (!starts_at || !ends_at || ends_at <= starts_at) return { error: { code: "23514" } };
    if (values.owner !== context.userId) {
      return context.supabase.rpc("delegate_book", { p_organization_id: context.organizationId, p_owner: values.owner, p_kind: values.kind, p_title: values.title, p_starts_at: starts_at, p_ends_at: ends_at, p_place: values.place ?? undefined });
    }
    return context.supabase
      .from("pastor_calendar_entries")
      .insert({ organization_id: context.organizationId, owner_profile_id: context.userId, kind: values.kind, title: values.title, starts_at, ends_at, place: values.place, visibility: values.visibility })
      .select("id")
      .maybeSingle();
  });
}
export async function removeCalendarEntry(entryId: string): Promise<ActionResult> {
  if (!validId(entryId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("pastor_calendar_entries").delete().eq("id", entryId).select("id").maybeSingle());
}
const shareSchema = z.object({ profile: uuid, access: z.enum(["busy", "full", "book"], "optionInvalid"), until: optionalDate });
/** Shares my agenda with someone, or changes what they see: the busy hours, everything but the private, or that and the right to add. */
export async function shareAgenda(formData: FormData): Promise<ActionResult> {
  return write(shareSchema, formData, (context, values) =>
    context.supabase.rpc("share_my_agenda", {
      p_organization_id: context.organizationId,
      p_profile: values.profile,
      p_detail: values.access === "busy" ? "busy" : "full",
      p_can_book: values.access === "book",
      ...(values.until ? { p_until: values.until } : {}),
    }));
}
export async function stopSharing(delegationId: string): Promise<ActionResult> {
  if (!validId(delegationId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("pastor_calendar_delegates").update({ revoked_at: new Date().toISOString() }).eq("id", delegationId).select("id").maybeSingle());
}

const planSchema = z.object({ year: z.string().regex(/^20\d{2}$/, "numberInvalid").transform(Number), theme: required(200), objectives: text(3000) });
export async function createYearPlan(formData: FormData): Promise<ActionResult> {
  return write(planSchema, formData, (context, values) => context.supabase.from("ministry_year_plans").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const planUpdate = z.object({ theme: required(200), objectives: text(3000), status: z.enum(["draft", "approved"], "optionInvalid") });
export async function updateYearPlan(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(planUpdate, formData, (context, values) => context.supabase.from("ministry_year_plans").update(values).eq("id", planId).select("id").maybeSingle());
}
const monthSchema = z.object({ month: z.string().regex(/^([1-9]|1[0-2])$/, "optionInvalid").transform(Number), series: text(200), focus: text(600) });
export async function saveYearPlanMonth(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(monthSchema, formData, (context, values) =>
    context.supabase.from("ministry_year_plan_items").upsert({ organization_id: context.organizationId, plan_id: planId, ...values }, { onConflict: "plan_id,month" }).select("id").maybeSingle());
}

const slotSchema = z.object({ branch_id: uuid, service_date: date, service_label: required(120), preacher_person_id: optionalUuid, guest_speaker_id: optionalUuid, preacher_name: text(160), passage: text(200), series: text(200), title: text(200) });
export async function addPreachingSlot(formData: FormData): Promise<ActionResult> {
  return write(slotSchema, formData, async (context, { preacher_name, ...values }) => {
    if (values.preacher_person_id && values.guest_speaker_id) return { error: { code: "23514" } };
    // A name nobody knows yet joins the guest preachers by itself; the same name is never written twice.
    if (preacher_name && !values.preacher_person_id && !values.guest_speaker_id) {
      const { data: guests, error: unread } = await context.supabase.from("guest_speakers").select("id, name").eq("organization_id", context.organizationId).is("archived_at", null);
      if (unread) return { error: unread };
      const known = (guests ?? []).find((guest) => fold(guest.name) === fold(preacher_name));
      if (known) values.guest_speaker_id = known.id;
      else {
        const { data: added, error } = await context.supabase.from("guest_speakers").insert({ organization_id: context.organizationId, name: preacher_name }).select("id").maybeSingle();
        if (error || !added) return { error, data: null };
        values.guest_speaker_id = added.id;
      }
    }
    return context.supabase.from("preaching_schedule").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
const slotStatus = z.object({ status: option(SLOT_STATUSES) });
export async function setPreachingStatus(slotId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(slotId)) return fail("invalid");
  return write(slotStatus, formData, (context, values) => context.supabase.from("preaching_schedule").update(values).eq("id", slotId).select("id").maybeSingle());
}
const guestSchema = z.object({ name: required(160), church: text(200), phone: text(40), email: text(200) });
export async function addGuestSpeaker(formData: FormData): Promise<ActionResult> {
  return write(guestSchema, formData, (context, values) => context.supabase.from("guest_speakers").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}

const invitationSchema = z.object({ direction: z.enum(["incoming", "outgoing"], "optionInvalid"), counterpart: required(200), pastor_profile_id: optionalUuid, event_date: date, end_date: optionalDate, place: text(200), theme: text(300), note: text(1000) });
export async function recordInvitation(formData: FormData): Promise<ActionResult> {
  return write(invitationSchema, formData, (context, values) =>
    context.supabase
      .from("preaching_invitations")
      .insert({ organization_id: context.organizationId, ...values, pastor_profile_id: values.direction === "incoming" ? values.pastor_profile_id : null })
      .select("id")
      .maybeSingle());
}
const invitationStatus = z.object({ direction: z.enum(["incoming", "outgoing"], "optionInvalid"), status: option(INVITATION_STATUSES) });
/** Changes the state of an invitation. "Sent" here means a person says they sent it: nothing is sent by the platform. */
export async function setInvitationStatus(invitationId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(invitationId)) return fail("invalid");
  return write(invitationStatus, formData, async (context, values) => {
    if (!statusesFor(values.direction).includes(values.status)) return { error: { code: "23514" } };
    return context.supabase.from("preaching_invitations").update({ status: values.status }).eq("id", invitationId).eq("direction", values.direction).select("id").maybeSingle();
  });
}

const draftSchema = z.object({ title: required(200), passage: text(300), theme: text(300) });
export async function createSermonDraft(formData: FormData): Promise<ActionResult> {
  return write(draftSchema, formData, (context, values) => context.supabase.from("sermon_drafts").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
const draftUpdate = z.object({
  title: required(200),
  passage: text(300),
  theme: text(300),
  series: text(200),
  language: z.enum(["fr", "en"], "optionInvalid"),
  status: z.enum(["draft", "final"], "optionInvalid"),
  preach_on: optionalDate,
  body: z.string().max(60000, "tooLong").default(""),
});
export async function saveSermonDraft(draftId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(draftId)) return fail("invalid");
  return write(draftUpdate, formData, (context, values) => context.supabase.from("sermon_drafts").update(values).eq("id", draftId).select("id").maybeSingle());
}
export async function archiveSermonDraft(draftId: string): Promise<ActionResult> {
  if (!validId(draftId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("sermon_drafts").update({ archived_at: new Date().toISOString() }).eq("id", draftId).select("id").maybeSingle());
}

const callSchema = z.object({ person_id: optionalUuid, name: required(160), phone: text(40), reason: text(300), call_on: date, call_at: z.string().default("").pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid")).transform((value) => value || null) });
/** Someone to call back: a new line, or a correction. */
export async function saveCall(callId: string | null, formData: FormData): Promise<ActionResult> {
  if (callId !== null && !validId(callId)) return fail("invalid");
  return write(callSchema, formData, (context, values) =>
    callId
      ? context.supabase.from("pastor_call_reminders").update(values).eq("id", callId).select("id").maybeSingle()
      : context.supabase.from("pastor_call_reminders").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
export async function markCalled(callId: string, called: boolean): Promise<ActionResult> {
  if (!validId(callId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("pastor_call_reminders").update({ done_at: called ? new Date().toISOString() : null }).eq("id", callId).select("id").maybeSingle());
}
export async function postponeCall(callId: string, day: string): Promise<ActionResult> {
  if (!validId(callId) || !date.safeParse(day).success) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("pastor_call_reminders").update({ call_on: day }).eq("id", callId).select("id").maybeSingle());
}
export async function removeCall(callId: string): Promise<ActionResult> {
  if (!validId(callId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("pastor_call_reminders").delete().eq("id", callId).select("id").maybeSingle());
}

const programmeSchema = z
  .object({ title: z.string().trim().min(2, "required").max(160, "tooLong"), category: z.string().refine(isCategory, "optionInvalid"), starts_on: date, ends_on: optionalDate, theme: text(200), speakers: z.string().max(4000, "tooLong").default(""), place: text(200), description: text(2000), branch_id: optionalUuid })
  .refine((values) => !values.ends_on || values.ends_on >= values.starts_on, { path: ["ends_on"], message: "endBeforeStart" });
/**
 * A seminar, a retreat… in a few words. It is the same record as in Activités:
 * what is filled in there (budget, actions, speakers' days) stays as it is.
 */
export async function saveProgramme(activityId: string | null, formData: FormData): Promise<ActionResult> {
  if (activityId !== null && !validId(activityId)) return fail("invalid");
  return write(programmeSchema, formData, async (context, values) => {
    const { speakers, branch_id, ...sheet } = values;
    const end = sheet.ends_on ?? sheet.starts_on;
    let kept: Record<string, unknown> = {};
    let before: { name: string; from_on: string | null; to_on: string | null; topic: string | null; contact: string | null }[] = [];
    let moved = false;
    if (activityId) {
      const [{ data: row, error }, known] = await Promise.all([
        context.supabase.from("church_activities").select("starts_on, dates_to_confirm, status, goal, audience, lead, expected, notes").eq("id", activityId).maybeSingle(),
        context.supabase.from("activity_speakers").select("name, from_on, to_on, topic, contact").eq("activity_id", activityId),
      ]);
      if (error ?? known.error) return { error: error ?? known.error };
      if (!row) return { error: { code: "42501" } };
      const { starts_on, ...rest } = row;
      kept = rest;
      moved = starts_on !== sheet.starts_on;
      before = known.data ?? [];
    }
    const list = speakerNames(speakers).flatMap((name) => {
      const same = before.filter((speaker) => speaker.name === name);
      // Days left outside the new dates are forgotten; the name stays. When the first day moves, the database moves them.
      return same.length ? same.map((speaker) => (!moved && speaker.from_on && (speaker.from_on < sheet.starts_on || (speaker.to_on ?? speaker.from_on) > end) ? { ...speaker, from_on: null, to_on: null } : speaker)) : [{ name }];
    });
    return context.supabase.rpc("act_save", { p_activity: activityId, p_branch: activityId ? null : branch_id, p: { ...kept, ...sheet, ends_on: end, speakers: list } as never });
  });
}
export async function removeProgramme(activityId: string): Promise<ActionResult> {
  if (!validId(activityId)) return fail("invalid");
  return write(null, null, async (context) => {
    const { error } = await context.supabase.rpc("act_remove", { p_activity: activityId });
    return { error };
  });
}

const phoneSchema = z.object({ endpoint: z.url().max(1000), keys: z.object({ p256dh: z.string().max(100), auth: z.string().max(40) }) });
/** This phone will ring for its owner's calls. */
export async function subscribePhone(subscription: string, locale: string): Promise<{ ok: boolean }> {
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  let parsed;
  try {
    parsed = phoneSchema.safeParse(JSON.parse(subscription));
  } catch {
    return { ok: false };
  }
  if (!parsed.success) return { ok: false };
  const { error } = await context.supabase.rpc("push_subscribe", { p_organization_id: context.organizationId, p: { endpoint: parsed.data.endpoint, ...parsed.data.keys, locale } });
  if (error) console.error("[phone]", error.code, error.message);
  return { ok: !error };
}
export async function unsubscribePhone(endpoint: string): Promise<{ ok: boolean }> {
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  const { error } = await context.supabase.rpc("push_unsubscribe", { p_endpoint: String(endpoint) });
  return { ok: !error };
}
export async function testPhone(endpoint: string): Promise<{ ok: boolean }> {
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  const { data, error } = await context.supabase.rpc("push_test", { p_endpoint: String(endpoint) });
  return { ok: !error && data === true };
}

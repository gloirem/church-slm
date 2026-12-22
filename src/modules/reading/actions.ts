"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { buildProgramme, DEVOTIONAL_KINDS, FORMATION_KINDS, isTriggerCode, MILESTONES, oneOfKind, parseReadingLines, PLAN_KINDS, type PlanStatus } from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const planSchema = z.object({
  title: z.string().trim().min(1, "required").max(120, "tooLong"),
  description: z.string().trim().max(600, "tooLong").default(""),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"),
});
const wordSchema = z.object({ body: z.string().trim().min(1, "required").max(500, "tooLong") });

export async function createPlan(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const parsed = planSchema.safeParse(form);
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const kind = oneOfKind(PLAN_KINDS, form.kind, "custom");
  const translation = (form.translation ?? "").trim().slice(0, 80);
  const branchId = form.branch_id && validId(form.branch_id) ? form.branch_id : null;
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("reading_plans")
    .insert({ organization_id: context.organizationId, ...parsed.data, description: parsed.data.description || null, kind, translation: translation || null, branch_id: branchId })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  // A ready-made programme arrives with its daily references (references only, never the text).
  const references = buildProgramme(kind, form.language === "en" ? "en" : "fr");
  if (references.length > 0) {
    const filled = await context.supabase
      .from("reading_plan_days")
      .insert(references.map((reference, index) => ({ organization_id: context.organizationId, plan_id: data.id, day_number: index + 1, reference })));
    if (filled.error) return failure(filled.error);
  }
  return { ok: true, id: data.id };
}

/** Adds the typed lines as the next days of the plan. */
export async function addPlanDays(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const days = parseReadingLines(readForm(formData).lines ?? "");
  if (days.length === 0) return fail("invalid", { lines: "required" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const last = await context.supabase.from("reading_plan_days").select("day_number").eq("plan_id", planId).order("day_number", { ascending: false }).limit(1);
  if (last.error) return failure(last.error);
  const start = last.data?.[0]?.day_number ?? 0;
  if (start + days.length > 400) return fail("invalid", { lines: "tooLong" });
  const { error } = await context.supabase
    .from("reading_plan_days")
    .insert(days.map((day, index) => ({ organization_id: context.organizationId, plan_id: planId, day_number: start + index + 1, ...day })));
  if (error) return failure(error);
  refresh();
  return { ok: true, id: planId };
}

export async function removeLastDay(planId: string): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const last = await context.supabase.from("reading_plan_days").select("id").eq("plan_id", planId).order("day_number", { ascending: false }).limit(1);
  if (last.error) return failure(last.error);
  if (!last.data?.[0]) return fail("refused");
  const { error } = await context.supabase.from("reading_plan_days").delete().eq("id", last.data[0].id);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: planId };
}

export async function setPlanStatus(planId: string, status: PlanStatus): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("reading_plans").update({ status }).eq("id", planId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** A leader's word to a reader; `milestone` marks a congratulation that is sent once. */
export async function sendWord(planId: string, personId: string, milestone: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(planId) || !validId(personId)) return fail("invalid");
  if (milestone !== null && !(MILESTONES as readonly string[]).includes(milestone)) return fail("invalid");
  const parsed = wordSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("send_encouragement", {
    p_person_id: personId,
    p_body: parsed.data.body,
    p_plan_id: planId,
    p_milestone: milestone ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: personId };
}

/** The signed-in person's own record in this church, or nothing. */
async function myPerson() {
  const context = await staffContext();
  if (!context.ok) return context;
  const { data: claims } = await context.supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return { ok: false, result: fail("signedOut") } as const;
  const { data: person } = await context.supabase
    .from("persons")
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("profile_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (!person) return { ok: false, result: fail("notAllowed") } as const;
  return { ...context, personId: person.id };
}

export async function joinPlan(planId: string): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const me = await myPerson();
  if (!me.ok) return me.result;
  const { data, error } = await me.supabase
    .from("reading_enrollments")
    .insert({ organization_id: me.organizationId, plan_id: planId, person_id: me.personId })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** "I have finished this reading." The database checks the enrollment is the caller's and the day is open. */
export async function completeDay(enrollmentId: string, dayNumber: number): Promise<ActionResult> {
  if (!validId(enrollmentId) || !Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 400) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase
    .from("reading_completions")
    .insert({ organization_id: context.organizationId, enrollment_id: enrollmentId, day_number: dayNumber });
  // Already confirmed (double tap, two devices): the reading is done, which is what was asked.
  if (error && error.code !== "23505") return failure(error);
  refresh();
  return { ok: true, id: enrollmentId };
}

/** Private note on a day. An empty text removes the note. */
export async function saveReflection(enrollmentId: string, dayNumber: number, formData: FormData): Promise<ActionResult> {
  if (!validId(enrollmentId) || !Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 400) return fail("invalid");
  const body = (readForm(formData).body ?? "").trim();
  if (body.length > 2000) return fail("invalid", { body: "tooLong" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = body
    ? await context.supabase
        .from("reading_reflections")
        .upsert({ organization_id: context.organizationId, enrollment_id: enrollmentId, day_number: dayNumber, body, updated_at: new Date().toISOString() }, { onConflict: "enrollment_id,day_number" })
    : await context.supabase.from("reading_reflections").delete().eq("enrollment_id", enrollmentId).eq("day_number", dayNumber);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: enrollmentId };
}

export async function setSharing(enrollmentId: string, share: boolean): Promise<ActionResult> {
  if (!validId(enrollmentId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("reading_enrollments").update({ share_progress: share }).eq("id", enrollmentId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

// ---------------------------------------------------------------------------
// Division 04, second part
// ---------------------------------------------------------------------------
const clean = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max) || null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const httpsUrl = (value: string | undefined) => {
  const url = (value ?? "").trim();
  return url === "" ? null : /^https:\/\/\S+$/.test(url) && url.length <= 1000 ? url : undefined;
};

/** The question, prayer point and devotional of one day of a plan. */
export async function saveDayContent(planId: string, formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const dayNumber = Number(form.day_number);
  if (!validId(planId) || !Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 400) return fail("invalid", { day_number: "invalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("reading_plan_days")
    .update({ reflection_question: clean(form.reflection_question, 600), prayer_point: clean(form.prayer_point, 600), devotional: clean(form.devotional, 4000) })
    .eq("plan_id", planId)
    .eq("day_number", dayNumber)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("invalid", { day_number: "invalid" });
}

/** The church's own wording for one automatic message, and whether it is sent. */
export async function saveTrigger(code: string, formData: FormData): Promise<ActionResult> {
  if (!isTriggerCode(code)) return fail("invalid");
  const form = readForm(formData);
  const message_fr = (form.message_fr ?? "").trim();
  const message_en = (form.message_en ?? "").trim();
  const errors: Record<string, string> = {};
  if (!message_fr) errors.message_fr = "required";
  if (!message_en) errors.message_en = "required";
  if (message_fr.length > 500) errors.message_fr = "tooLong";
  if (message_en.length > 500) errors.message_en = "tooLong";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase
    .from("reading_triggers")
    .upsert({ organization_id: context.organizationId, code, enabled: form.enabled === "on", message_fr, message_en }, { onConflict: "organization_id,code" });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: code };
}

/** Sends the "no reading for N days" messages that are due for this plan. */
export async function runNudges(planId: string): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("run_reading_nudges", { p_plan_id: planId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: planId };
}

export async function addReadingFollowup(planId: string, personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId) || !validId(personId)) return fail("invalid");
  const form = readForm(formData);
  if (!DATE.test(form.due_on ?? "")) return fail("invalid", { due_on: "dateInvalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  // The local church is set by the database from the reader's record.
  const { error } = await context.supabase
    .from("reading_followups")
    .insert({ organization_id: context.organizationId, plan_id: planId, person_id: personId, due_on: form.due_on ?? "", note: clean(form.note, 300) });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: personId };
}

export async function closeReadingFollowup(followupId: string): Promise<ActionResult> {
  if (!validId(followupId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("reading_followups").update({ status: "done" }).eq("id", followupId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function createDevotional(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const title = (form.title ?? "").trim();
  const audio = httpsUrl(form.audio_url);
  const video = httpsUrl(form.video_url);
  const errors: Record<string, string> = {};
  if (!title) errors.title = "required";
  if (title.length > 200) errors.title = "tooLong";
  if ((form.body ?? "").length > 20000) errors.body = "tooLong";
  if (!DATE.test(form.publish_on ?? "")) errors.publish_on = "dateInvalid";
  if (audio === undefined) errors.audio_url = "invalid";
  if (video === undefined) errors.video_url = "invalid";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("devotionals")
    .insert({
      organization_id: context.organizationId,
      title,
      kind: oneOfKind(DEVOTIONAL_KINDS, form.kind, "daily"),
      language: form.language === "en" ? "en" : "fr",
      scripture_ref: clean(form.scripture_ref, 200),
      body: (form.body ?? "").trim(),
      reflection_questions: clean(form.reflection_questions, 2000),
      audio_url: audio ?? null,
      video_url: video ?? null,
      publish_on: form.publish_on,
    })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function setDevotionalStatus(devotionalId: string, status: PlanStatus): Promise<ActionResult> {
  if (!validId(devotionalId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("devotionals").update({ status }).eq("id", devotionalId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function createProgramme(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const title = (form.title ?? "").trim();
  const errors: Record<string, string> = {};
  if (!title) errors.title = "required";
  if (title.length > 200) errors.title = "tooLong";
  if (form.starts_on && !DATE.test(form.starts_on)) errors.starts_on = "dateInvalid";
  if (form.ends_on && !DATE.test(form.ends_on)) errors.ends_on = "dateInvalid";
  if (form.starts_on && form.ends_on && form.ends_on < form.starts_on) errors.ends_on = "dateInvalid";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("formation_programmes")
    .insert({
      organization_id: context.organizationId,
      title,
      kind: oneOfKind(FORMATION_KINDS, form.kind, "prayer"),
      description: clean(form.description, 2000),
      starts_on: form.starts_on || null,
      ends_on: form.ends_on || null,
    })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function setProgrammeStatus(programmeId: string, status: PlanStatus): Promise<ActionResult> {
  if (!validId(programmeId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("formation_programmes").update({ status }).eq("id", programmeId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** Adds a step at the end of a formation programme. */
export async function addProgrammeStep(programmeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(programmeId)) return fail("invalid");
  const form = readForm(formData);
  const title = (form.title ?? "").trim();
  if (!title) return fail("invalid", { title: "required" });
  if (title.length > 200) return fail("invalid", { title: "tooLong" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const last = await context.supabase.from("formation_steps").select("sort_order").eq("programme_id", programmeId).order("sort_order", { ascending: false }).limit(1);
  if (last.error) return failure(last.error);
  const { error } = await context.supabase.from("formation_steps").insert({
    organization_id: context.organizationId,
    programme_id: programmeId,
    sort_order: Math.min(9999, (last.data?.[0]?.sort_order ?? 0) + 10),
    title,
    instructions: clean(form.instructions, 3000),
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: programmeId };
}

export async function joinProgramme(programmeId: string): Promise<ActionResult> {
  if (!validId(programmeId)) return fail("invalid");
  const me = await myPerson();
  if (!me.ok) return me.result;
  const again = await me.supabase.from("formation_participants").update({ left_at: null }).eq("programme_id", programmeId).eq("person_id", me.personId).select("id").maybeSingle();
  if (again.error) return failure(again.error);
  if (!again.data) {
    // The local church is set by the database from the person's record.
    const { error } = await me.supabase.from("formation_participants").insert({ organization_id: me.organizationId, programme_id: programmeId, person_id: me.personId });
    if (error) return failure(error);
  }
  refresh();
  return { ok: true, id: programmeId };
}

export async function leaveProgramme(participantId: string): Promise<ActionResult> {
  if (!validId(participantId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("formation_participants").update({ left_at: new Date().toISOString() }).eq("id", participantId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** "I have done this step." The note is the participant's own. */
export async function checkInStep(participantId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(participantId) || !validId(stepId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase
    .from("formation_checkins")
    .insert({ organization_id: context.organizationId, participant_id: participantId, step_id: stepId, note: clean(readForm(formData).note, 1000) });
  if (error && error.code !== "23505") return failure(error);
  refresh();
  return { ok: true, id: stepId };
}

/** The reader's own reminder and message preferences. */
export async function savePreferences(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const time = (form.reminder_time ?? "").trim();
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail("invalid", { reminder_time: "invalid" });
  const me = await myPerson();
  if (!me.ok) return me.result;
  const { error } = await me.supabase.from("reading_preferences").upsert(
    {
      organization_id: me.organizationId,
      person_id: me.personId,
      auto_messages: form.auto_messages === "on",
      reminder_time: time || null,
      channel_email: form.channel_email === "on",
      channel_whatsapp: form.channel_whatsapp === "on",
      channel_push: form.channel_push === "on",
    },
    { onConflict: "person_id" },
  );
  if (error) return failure(error);
  refresh();
  return { ok: true, id: me.personId };
}

/** Attaches a reader of the Bible app to a record: the days read follow. */
export async function linkReader(readerId: string, personId: string): Promise<ActionResult> {
  if (!validId(readerId) || !validId(personId)) return fail("invalid");
  return readerCall((supabase) => supabase.rpc("bible_reader_link", { p_reader: readerId, p_person: personId }), readerId);
}

/** Creates a visitor's record from what the reader wrote in the Bible app. */
export async function createFromReader(readerId: string, formData: FormData): Promise<ActionResult> {
  const branchId = readForm(formData).branch_id ?? "";
  if (!validId(readerId) || !validId(branchId)) return fail("invalid");
  return readerCall((supabase) => supabase.rpc("bible_reader_create", { p_reader: readerId, p_branch: branchId }), readerId);
}

export async function ignoreReader(readerId: string): Promise<ActionResult> {
  if (!validId(readerId)) return fail("invalid");
  return readerCall((supabase) => supabase.rpc("bible_reader_ignore", { p_reader: readerId }), readerId);
}

type StaffClient = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>["supabase"];
async function readerCall(call: (supabase: StaffClient) => PromiseLike<{ error: { code?: string; message?: string } | null }>, id: string): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await call(context.supabase);
  if (error) return failure(error);
  refresh();
  return { ok: true, id };
}

"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { MILESTONES, parseReadingLines, type PlanStatus } from "./model";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const planSchema = z.object({
  title: z.string().trim().min(1, "required").max(120, "tooLong"),
  description: z.string().trim().max(600, "tooLong").default(""),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"),
});
const wordSchema = z.object({ body: z.string().trim().min(1, "required").max(500, "tooLong") });

export async function createPlan(formData: FormData): Promise<ActionResult> {
  const parsed = planSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("reading_plans")
    .insert({ organization_id: context.organizationId, ...parsed.data, description: parsed.data.description || null })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  return data ? { ok: true, id: data.id } : fail("notAllowed");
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

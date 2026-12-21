"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "@/modules/members/context";
import { sheetFromForm } from "./model";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.union([z.literal(""), date]).transform((value) => value || null);
const optionalText = (max: number) => z.string().trim().max(max, "tooLong").transform((value) => value || null);

const newInterview = z
  .object({
    branch_id: z.string().refine((value) => UUID_SCHEMA.safeParse(value).success, "optionInvalid"),
    person_id: z.union([z.literal(""), z.string().refine((value) => UUID_SCHEMA.safeParse(value).success, "optionInvalid")]).transform((value) => value || null),
    external_name: optionalText(160),
    interview_on: date,
    interview_time: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/, "timeInvalid")]).transform((value) => value || null),
    counselor_name: optionalText(120),
    next_followup_on: optionalDate,
    notes: optionalText(8000),
  })
  .refine((values) => values.person_id || values.external_name, { path: ["external_name"], message: "required" })
  .refine((values) => !values.next_followup_on || values.next_followup_on >= values.interview_on, { path: ["next_followup_on"], message: "endBeforeStart" });

const read = (formData: FormData) =>
  Object.fromEntries(["branch_id", "person_id", "external_name", "interview_on", "interview_time", "counselor_name", "next_followup_on", "notes"].map((key) => [key, String(formData.get(key) ?? "")]));

/** Records an interview; the counsellor holding it is the person writing it. */
export async function createInterview(formData: FormData): Promise<ActionResult> {
  const parsed = newInterview.safeParse(read(formData));
  if (!parsed.success) return fail("invalid", Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("pastoral_interviews")
    .insert({ ...parsed.data, organization_id: context.organizationId, counselor_profile_id: context.userId, sheet: sheetFromForm(formData) as never })
    .select("id")
    .single();
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data.id };
}

const sheetUpdate = z.object({
  interview_on: date,
  interview_time: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "timeInvalid")]).transform((value) => (value ? value.slice(0, 5) : null)),
  counselor_name: optionalText(120),
  next_followup_on: optionalDate,
  notes: optionalText(8000),
});

/** Saves the sheet and the details of an interview the user may see. */
export async function saveInterview(id: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(id).success) return fail("invalid");
  const parsed = sheetUpdate.safeParse(read(formData));
  if (!parsed.success) return fail("invalid", Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
  if (parsed.data.next_followup_on && parsed.data.next_followup_on < parsed.data.interview_on) return fail("invalid", { next_followup_on: "endBeforeStart" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("pastoral_interviews")
    .update({ ...parsed.data, sheet: sheetFromForm(formData) as never })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id };
}

/** Takes an interview written by mistake out of the register (kept, never deleted). */
export async function archiveInterview(id: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(id).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("pastoral_interviews").update({ archived_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id };
}

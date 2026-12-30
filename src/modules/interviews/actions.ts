"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "@/modules/members/context";
import { sheetFromForm } from "./model";
import { chosenNeeds, normaliseLabel } from "./people";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.union([z.literal(""), date]).transform((value) => value || null);
const optionalText = (max: number) => z.string().trim().max(max, "tooLong").transform((value) => value || null);

const newInterview = z
  .object({
    branch_id: z.union([z.literal(""), z.string().refine((value) => UUID_SCHEMA.safeParse(value).success, "optionInvalid")]),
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
  // As in 7.5, the church is the person's own; otherwise the one the form proposed.
  let branchId = parsed.data.branch_id;
  if (parsed.data.person_id) {
    const { data: person } = await context.supabase.from("persons").select("primary_branch_id").eq("id", parsed.data.person_id).maybeSingle();
    branchId = person?.primary_branch_id ?? branchId;
  }
  if (!branchId) return fail("invalid");
  const { data, error } = await context.supabase
    .from("pastoral_interviews")
    .insert({ ...parsed.data, branch_id: branchId, organization_id: context.organizationId, counselor_profile_id: context.userId, sheet: sheetFromForm(formData) as never })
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

const commentSchema = z.object({
  comment_on: date,
  label: z.string().trim().min(1, "required").max(40, "tooLong"),
  body: z.string().trim().min(1, "required").max(4000, "tooLong"),
});

/** The person's needs ticked as settled in the form of a note. */
const settled = (formData: FormData) => formData.getAll("settled").map(String).filter((id) => UUID_SCHEMA.safeParse(id).success).slice(0, 50);

/** The other groups the person joins with this note. */
const also = (formData: FormData) => chosenNeeds(formData.getAll("also").map(String));
const tooMany = (names: string[]) => names.length > 20 || names.some((name) => name.length > 40);

/** A pastor's note on a person, with the need it is about; written during an interview, it stays tied to it. */
export async function addComment(formData: FormData): Promise<ActionResult> {
  const parsed = commentSchema.safeParse({ comment_on: formData.get("comment_on"), label: formData.get("label"), body: formData.get("body") });
  if (!parsed.success) return fail("invalid", Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
  const personId = String(formData.get("person_id") ?? "");
  const externalName = String(formData.get("external_name") ?? "").trim().slice(0, 160);
  const branchId = String(formData.get("branch_id") ?? "");
  const interviewId = String(formData.get("interview_id") ?? "");
  if (!UUID_SCHEMA.safeParse(branchId).success || (!UUID_SCHEMA.safeParse(personId).success && !externalName)) return fail("invalid");
  const groups = also(formData);
  if (tooMany(groups)) return fail("invalid", { also: "tooLong" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: me } = await context.supabase.from("profiles").select("display_name").eq("id", context.userId).maybeSingle();
  const member = UUID_SCHEMA.safeParse(personId).success;
  const { error } = await context.supabase.rpc("save_pastoral_note", {
    p_id: null,
    p: {
      organization_id: context.organizationId,
      branch_id: branchId,
      person_id: member ? personId : "",
      external_name: member ? "" : externalName,
      comment_on: parsed.data.comment_on,
      label: normaliseLabel(parsed.data.label, JSON.parse(String(formData.get("known") ?? "[]")) as { key: string; text: string }[]),
      body: parsed.data.body,
      interview_id: UUID_SCHEMA.safeParse(interviewId).success ? interviewId : "",
      author_name: (me as { display_name?: string | null } | null)?.display_name ?? "",
      also: groups,
    },
    p_settled: settled(formData),
  });
  if (error) return failure(error);
  refresh();
  return { ok: true };
}

/** The author corrects their note. */
export async function updateComment(id: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(id).success) return fail("invalid");
  const parsed = commentSchema.safeParse({ comment_on: formData.get("comment_on"), label: formData.get("label"), body: formData.get("body") });
  if (!parsed.success) return fail("invalid", Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
  const groups = also(formData);
  if (tooMany(groups)) return fail("invalid", { also: "tooLong" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("save_pastoral_note", { p_id: id, p: { ...parsed.data, label: normaliseLabel(parsed.data.label, []), also: groups }, p_settled: settled(formData) });
  if (error) return failure(error);
  refresh();
  return { ok: true };
}

/** The author deletes their note (as in 7.5). */
export async function deleteComment(id: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(id).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("pastoral_comments").delete().eq("id", id).select("id").maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true };
}

/** 7.5's "Modifier": date, time, pastor, next follow-up and notes of an interview, then back to its sheet. */
export async function updateInterviewDetails(id: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(id).success) return fail("invalid");
  const parsed = sheetUpdate.safeParse(read(formData));
  if (!parsed.success) return fail("invalid", Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
  if (parsed.data.next_followup_on && parsed.data.next_followup_on < parsed.data.interview_on) return fail("invalid", { next_followup_on: "endBeforeStart" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("pastoral_interviews").update(parsed.data).eq("id", id).select("id").maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id };
}

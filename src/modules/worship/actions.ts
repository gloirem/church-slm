"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { addDays, APPROVERS, FILE_PARTS, FILE_TYPES, MAX_FILE_BYTES, MOMENTS, moved, PRESENCE, readRef, TEAM_PARTS, type Presence } from "./model";

const BUCKET = "worship-scores";
const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const clock = z.string().regex(/^\d{2}:\d{2}$/, "timeInvalid");
const optionalClock = z.string().trim().default("").pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
type Answer = { error: { code?: string; message?: string } | null; data?: unknown };
/** One write with the person's own rights. No row back means the database did not let them. */
async function write<S extends z.ZodType>(schema: S | null, formData: FormData | null, run: (context: Context, values: z.infer<S>) => PromiseLike<Answer>): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as z.infer<S>);
  if (error) return failure(error);
  if (data === null) return fail("notAllowed");
  refresh();
  const id = data && typeof data === "object" && "id" in data && typeof data.id === "string" ? data.id : typeof data === "string" ? data : "ok";
  return { ok: true, id };
}
const idOnly = (id: string, run: (context: Context) => PromiseLike<Answer>) => (validId(id) ? write(null, null, run) : Promise.resolve(fail("invalid")));
const wrongOrder = (formData: FormData) => {
  const [start, end] = [String(formData.get("starts_at") ?? ""), String(formData.get("ends_at") ?? "")];
  return Boolean(start && end && end <= start);
};

// Rehearsals ---------------------------------------------------------------------

const slotSchema = z.object({ weekday: z.coerce.number("optionInvalid").int("optionInvalid").min(0, "optionInvalid").max(6, "optionInvalid"), starts_at: clock, ends_at: optionalClock, location: text(160), label: text(120), from_on: date });
export async function addSlot(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  if (wrongOrder(formData)) return fail("invalid", { ends_at: "timeInvalid" });
  return write(slotSchema, formData, (context, values) => context.supabase.from("worship_slots").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle());
}
/** No more rehearsals at this weekly time from today on; the past ones and their lists stay. */
export async function endSlot(slotId: string, today: string): Promise<ActionResult> {
  if (!date.safeParse(today).success) return fail("invalid");
  return idOnly(slotId, (context) => context.supabase.from("worship_slots").update({ until_on: addDays(today, -1) }).eq("id", slotId).select("id").maybeSingle());
}
const rehearsalSchema = z.object({ held_on: date, starts_at: clock, ends_at: optionalClock, location: text(160), label: text(120) });
export async function addRehearsal(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  if (wrongOrder(formData)) return fail("invalid", { ends_at: "timeInvalid" });
  return write(rehearsalSchema, formData, (context, values) => context.supabase.from("worship_rehearsals").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle());
}
async function rehearsalRow(context: Context, ref: string): Promise<{ id: string } | Answer> {
  const named = readRef(ref);
  if (!named) return { error: { code: "22023" } };
  if ("id" in named) return named;
  const { data, error } = await context.supabase.rpc("worship_rehearsal_open", { p_slot: named.slot, p_on: named.on });
  return error || !data ? { error: error ?? { code: "42501" } } : { id: data };
}
export async function cancelRehearsal(ref: string, cancelled: boolean): Promise<ActionResult> {
  return write(null, null, async (context) => {
    const row = await rehearsalRow(context, ref);
    if (!("id" in row)) return row;
    return context.supabase.from("worship_rehearsals").update({ cancelled }).eq("id", row.id).select("id").maybeSingle();
  });
}
/** Who came: one answer per person; those left blank stay unmarked. */
export async function savePresence(ministryId: string, ref: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  const marks = [...formData.entries()].flatMap(([key, value]) => {
    const person = key.startsWith("p_") ? key.slice(2) : "";
    return validId(person) && (PRESENCE as readonly unknown[]).includes(value) ? [{ person_id: person, state: value as Presence }] : [];
  });
  if (marks.length === 0 || marks.length > 500) return fail("refused");
  return write(null, null, async (context) => {
    const row = await rehearsalRow(context, ref);
    if (!("id" in row)) return row;
    return context.supabase
      .from("worship_attendance")
      .upsert(marks.map((mark) => ({ organization_id: context.organizationId, ministry_id: ministryId, rehearsal_id: row.id, ...mark })), { onConflict: "rehearsal_id,person_id" })
      .select("id")
      .then(({ data, error }) => ({ error, data: data?.length ? { id: row.id } : null }));
  });
}

// Songs --------------------------------------------------------------------------

const songSchema = z.object({
  title: required(160),
  author: text(160),
  language: text(40),
  song_key: text(12),
  tempo: z.string().trim().default("").transform((value) => (value === "" ? null : Number(value))).pipe(z.number("amountInvalid").int("amountInvalid").min(20, "amountInvalid").max(300, "amountInvalid").nullable()),
  link: z.string().trim().max(500, "tooLong").default("").pipe(z.string().regex(/^(https:\/\/\S+)?$/, "urlInvalid")).transform((value) => value || null),
  note: text(1000),
  lyrics: text(20000),
  chords: text(20000),
});
export async function saveSong(ministryId: string, songId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || (songId !== null && !validId(songId))) return fail("invalid");
  return write(songSchema, formData, (context, values) =>
    songId
      ? context.supabase.from("worship_songs").update(values).eq("id", songId).select("id").maybeSingle()
      : context.supabase.from("worship_songs").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle(),
  );
}
/** A song no list ever used is deleted with its files; one that was sung is put away, its history stays. */
export async function removeSong(songId: string): Promise<ActionResult> {
  return idOnly(songId, async (context) => {
    const [{ data: used, error }, { data: files }] = await Promise.all([
      context.supabase.from("worship_programme_songs").select("id").eq("song_id", songId).limit(1),
      context.supabase.from("worship_song_files").select("storage_path").eq("song_id", songId),
    ]);
    if (error) return { error };
    if (used?.length) return context.supabase.from("worship_songs").update({ archived_at: new Date().toISOString() }).eq("id", songId).select("id").maybeSingle();
    if (files?.length) await context.supabase.storage.from(BUCKET).remove(files.map((file) => file.storage_path));
    return context.supabase.from("worship_songs").delete().eq("id", songId).select("id").maybeSingle();
  });
}
export async function restoreSong(songId: string): Promise<ActionResult> {
  return idOnly(songId, (context) => context.supabase.from("worship_songs").update({ archived_at: null }).eq("id", songId).select("id").maybeSingle());
}
export async function setToLearn(ministryId: string, songId: string, wanted: boolean): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return idOnly(songId, (context) =>
    wanted
      ? context.supabase.from("worship_practice").upsert({ organization_id: context.organizationId, ministry_id: ministryId, song_id: songId }, { onConflict: "ministry_id,song_id" }).select("id").maybeSingle()
      : context.supabase.from("worship_practice").delete().eq("ministry_id", ministryId).eq("song_id", songId).select("id").maybeSingle(),
  );
}
const learnSchema = z.object({ song_id: uuid });
export async function addToLearn(ministryId: string, formData: FormData): Promise<ActionResult> {
  const parsed = learnSchema.safeParse(readForm(formData));
  return parsed.success ? setToLearn(ministryId, parsed.data.song_id, true) : fail("invalid", fieldErrors(parsed.error));
}

const fileSchema = z.object({ part: option(FILE_PARTS), title: text(160) });
export async function addSongFile(songId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(songId)) return fail("invalid");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("invalid", { file: "fileRequired" });
  const extension = FILE_TYPES[file.type];
  if (!extension) return fail("invalid", { file: "fileType" });
  if (file.size > MAX_FILE_BYTES) return fail("invalid", { file: "fileTooLarge" });
  return write(fileSchema, formData, async (context, values) => {
    const { data: song, error } = await context.supabase.from("worship_songs").select("ministry_id, organization_id").eq("id", songId).maybeSingle();
    if (error || !song) return { error, data: null };
    const id = crypto.randomUUID();
    const path = `${song.organization_id}/${songId}/${id}.${extension}`;
    const title = values.title ?? (file.name.replace(/\.[^.]+$/, "").trim().slice(0, 160) || "Partition");
    const row = await context.supabase.from("worship_song_files").insert({ id, organization_id: song.organization_id, ministry_id: song.ministry_id, song_id: songId, part: values.part, title, storage_path: path, mime: file.type }).select("id").maybeSingle();
    if (row.error || !row.data) return row;
    const upload = await context.supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) {
      console.error("[worship] upload", upload.error.message);
      await context.supabase.from("worship_song_files").delete().eq("id", id);
      return { error: { code: "upload", message: upload.error.message } };
    }
    return { error: null, data: { id: songId } };
  });
}
export async function removeSongFile(fileId: string): Promise<ActionResult> {
  return idOnly(fileId, async (context) => {
    const { data: file } = await context.supabase.from("worship_song_files").select("storage_path").eq("id", fileId).maybeSingle();
    if (!file) return { error: null, data: null };
    const removed = await context.supabase.storage.from(BUCKET).remove([file.storage_path]);
    if (removed.error) return { error: { code: "remove", message: removed.error.message } };
    return context.supabase.from("worship_song_files").delete().eq("id", fileId).select("id").maybeSingle();
  });
}
/** A link that works for ten minutes, for those the database lets read the score. */
export async function openSongFile(fileId: string): Promise<string | null> {
  if (!validId(fileId)) return null;
  const context = await staffContext();
  if (!context.ok) return null;
  const { data: file } = await context.supabase.from("worship_song_files").select("storage_path").eq("id", fileId).maybeSingle();
  if (!file) return null;
  const { data, error } = await context.supabase.storage.from(BUCKET).createSignedUrl(file.storage_path, 600);
  if (error) console.error("[worship] open", error.message);
  return data?.signedUrl ?? null;
}

// Lists for the services ------------------------------------------------------------

const programmeSchema = z.object({ kind: option(["service", "special"] as const), title: required(160), held_on: date, starts_at: optionalClock, note: text(1000) });
export async function saveProgramme(ministryId: string, programmeId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || (programmeId !== null && !validId(programmeId))) return fail("invalid");
  return write(programmeSchema, formData, (context, values) =>
    programmeId
      ? context.supabase.from("worship_programmes").update(values).eq("id", programmeId).select("id").maybeSingle()
      : context.supabase.from("worship_programmes").insert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }).select("id").maybeSingle(),
  );
}
export async function deleteProgramme(programmeId: string): Promise<ActionResult> {
  return idOnly(programmeId, (context) => context.supabase.from("worship_programmes").delete().eq("id", programmeId).select("id").maybeSingle());
}
const programmeSongSchema = z.object({ song_id: uuid, moment: option(MOMENTS), song_key: text(12), lead_person_id: optionalUuid, note: text(300) });
export async function addProgrammeSong(ministryId: string, programmeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || !validId(programmeId)) return fail("invalid");
  return write(programmeSongSchema, formData, async (context, values) => {
    const { data: last } = await context.supabase.from("worship_programme_songs").select("sort_order").eq("programme_id", programmeId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
    return context.supabase.from("worship_programme_songs").insert({ organization_id: context.organizationId, ministry_id: ministryId, programme_id: programmeId, sort_order: Math.min((last?.sort_order ?? 0) + 10, 9999), ...values }).select("id").maybeSingle();
  });
}
const editSongSchema = programmeSongSchema.omit({ song_id: true });
export async function updateProgrammeSong(rowId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(rowId)) return fail("invalid");
  return write(editSongSchema, formData, (context, values) => context.supabase.from("worship_programme_songs").update(values).eq("id", rowId).select("id").maybeSingle());
}
export async function moveProgrammeSong(programmeId: string, rowId: string, step: -1 | 1): Promise<ActionResult> {
  if (!validId(programmeId) || (step !== 1 && step !== -1)) return fail("invalid");
  return idOnly(rowId, async (context) => {
    const { data: rows, error } = await context.supabase.from("worship_programme_songs").select("id, sort_order").eq("programme_id", programmeId).order("sort_order").order("id");
    if (error) return { error };
    const answers = await Promise.all(
      moved(rows ?? [], rowId, step).flatMap((row, index) =>
        row.sort_order === (index + 1) * 10 ? [] : [context.supabase.from("worship_programme_songs").update({ sort_order: (index + 1) * 10 }).eq("id", row.id)],
      ),
    );
    return { error: answers.find((answer) => answer.error)?.error ?? null, data: "ok" };
  });
}
export async function removeProgrammeSong(rowId: string): Promise<ActionResult> {
  return idOnly(rowId, (context) => context.supabase.from("worship_programme_songs").delete().eq("id", rowId).select("id").maybeSingle());
}
const teamSchema = z.object({ person_id: uuid, part: option(TEAM_PARTS) });
export async function addTeamMember(ministryId: string, programmeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId) || !validId(programmeId)) return fail("invalid");
  return write(teamSchema, formData, (context, values) => context.supabase.from("worship_programme_team").insert({ organization_id: context.organizationId, ministry_id: ministryId, programme_id: programmeId, ...values }).select("id").maybeSingle());
}
export async function removeTeamMember(rowId: string): Promise<ActionResult> {
  return idOnly(rowId, (context) => context.supabase.from("worship_programme_team").delete().eq("id", rowId).select("id").maybeSingle());
}

const actSchema = z.object({ note: text(600) });
export async function actOnProgramme(programmeId: string, act: "submit" | "approve" | "return" | "reopen", formData: FormData): Promise<ActionResult> {
  if (!validId(programmeId)) return fail("invalid");
  if (act === "return" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(actSchema, formData, (context, values) => context.supabase.rpc("worship_programme_act", { p_programme: programmeId, p_act: act, p_note: values.note }));
}
const approverSchema = z.object({ approver: option(APPROVERS) });
export async function saveApprover(ministryId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(ministryId)) return fail("invalid");
  return write(approverSchema, formData, (context, values) => context.supabase.from("worship_settings").upsert({ organization_id: context.organizationId, ministry_id: ministryId, ...values }, { onConflict: "ministry_id" }).select("ministry_id").maybeSingle());
}

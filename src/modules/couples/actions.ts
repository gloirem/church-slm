"use server";

import type { Json } from "@/services/supabase/types";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { failure, staffContext } from "@/modules/members/context";

/**
 * The marriage department's files. The database decides who may read or write
 * them (`app.may_counsel_couples`); nothing about a couple is written to a log.
 */

const FILE_NO = /^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/;
const isId = (value: string) => UUID_SCHEMA.safeParse(value).success;

export async function saveCouple(ministryId: string, data: Json, version: number): Promise<{ ok: true; version: number } | { ok: false; reason: string }> {
  const id = data && typeof data === "object" && !Array.isArray(data) ? data.id : null;
  if (!isId(ministryId) || typeof id !== "string" || !FILE_NO.test(id) || !Number.isInteger(version)) return { ok: false, reason: "invalid" };
  const context = await staffContext();
  if (!context.ok) return { ok: false, reason: context.result.error };
  const { data: saved, error } = await context.supabase.rpc("couple_save", { p_ministry: ministryId, p_no: id, p_data: data, p_version: version });
  if (error?.code === "40001") return { ok: false, reason: "changed" };
  if (error?.code === "23505") return { ok: false, reason: "exists" };
  if (error || typeof saved !== "number") return { ok: false, reason: error ? failure({ code: error.code }).error : "failed" };
  return { ok: true, version: saved };
}

export async function saveCoupleConfig(ministryId: string, config: Json): Promise<{ ok: boolean }> {
  if (!isId(ministryId)) return { ok: false };
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  const { error } = await context.supabase.rpc("couple_config_save", { p_ministry: ministryId, p_config: config });
  return { ok: !error };
}

export async function saveCoupleLesson(ministryId: string, lesson: string, data: Json): Promise<{ ok: boolean }> {
  if (!isId(ministryId) || !/^s\d{2}$/.test(lesson)) return { ok: false };
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  const { error } = await context.supabase.rpc("couple_lesson_save", { p_ministry: ministryId, p_lesson: lesson, p_data: data });
  return { ok: !error };
}

export async function readCoupleCourse(ministryId: string, no: string): Promise<Json[] | null> {
  if (!isId(ministryId) || !FILE_NO.test(no)) return null;
  const context = await staffContext();
  if (!context.ok) return null;
  const { data } = await context.supabase.rpc("couple_course", { p_ministry: ministryId, p_no: no });
  return Array.isArray(data) ? data : null;
}

export async function setCoupleCourse(ministryId: string, no: string, side: string, open: boolean, person: string | null): Promise<boolean> {
  if (!isId(ministryId) || !FILE_NO.test(no) || (side !== "p1" && side !== "p2") || (person && !isId(person))) return false;
  const context = await staffContext();
  if (!context.ok) return false;
  const { error } = await context.supabase.rpc("couple_course_set", { p_ministry: ministryId, p_no: no, p_side: side, p_open: open, ...(person ? { p_person: person } : {}) });
  return !error;
}

/** A department's reference document, for its team only. */
export async function readMinistryDocument(documentId: string): Promise<{ file_name: string; mime: string; content: string } | null> {
  if (!isId(documentId)) return null;
  const context = await staffContext();
  if (!context.ok) return null;
  const { data } = await context.supabase.rpc("ministry_document", { p_document: documentId });
  return (data as { file_name: string; mime: string; content: string } | null) ?? null;
}

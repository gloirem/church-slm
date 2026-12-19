"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { isCheckInCode } from "@/modules/portal/model";
import { correctionSchema, countsSchema, sessionSchema } from "./schemas";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const ids = (formData: FormData, name: string) => [...new Set(formData.getAll(name).filter((value): value is string => typeof value === "string" && validId(value)))];

export async function createSession(formData: FormData): Promise<ActionResult> {
  const parsed = sessionSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("attendance_sessions")
    .insert({ organization_id: context.organizationId, ...parsed.data })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/**
 * Saves the ticks of the list on screen. `shown` holds every person of the
 * list, `present` the ticked ones: people who are not on screen are untouched.
 */
export async function saveRoster(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  const shown = ids(formData, "shown");
  const ticked = new Set(ids(formData, "present"));
  if (shown.length === 0) return { ok: true, id: sessionId };
  const context = await staffContext();
  if (!context.ok) return context.result;

  const existing = await context.supabase.from("attendance_records").select("person_id").eq("session_id", sessionId).in("person_id", shown);
  if (existing.error) return failure(existing.error);
  const already = new Set((existing.data ?? []).map((row) => row.person_id));
  const add = shown.filter((id) => ticked.has(id) && !already.has(id));
  const remove = shown.filter((id) => !ticked.has(id) && already.has(id));

  if (add.length > 0) {
    const { error } = await context.supabase
      .from("attendance_records")
      .insert(add.map((person_id) => ({ organization_id: context.organizationId, session_id: sessionId, person_id })));
    if (error) return failure(error);
  }
  if (remove.length > 0) {
    const { error } = await context.supabase.from("attendance_records").delete().eq("session_id", sessionId).in("person_id", remove);
    if (error) return failure(error);
  }
  refresh();
  return { ok: true, id: sessionId };
}

export async function saveCounts(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  const parsed = countsSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("attendance_sessions").update(parsed.data).eq("id", sessionId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function setSessionStatus(sessionId: string, status: "open" | "closed"): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("attendance_sessions").update({ status }).eq("id", sessionId).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function correctAttendance(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  const parsed = correctionSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("correct_attendance", {
    p_session_id: sessionId,
    p_person_id: parsed.data.person_id,
    p_present: parsed.data.present,
    p_reason: parsed.data.reason,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: sessionId };
}

/** The signed-in member checks themself in with the code of the QR shown at church. */
export async function selfCheckIn(code: string): Promise<ActionResult> {
  if (!isCheckInCode(code)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("self_check_in", { p_code: code });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: code };
}

"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import type { Json } from "@/services/supabase/types";
import { CELEBRATION_KINDS, todayIn } from "./celebrations";
import { fail, failure, readForm, staffContext } from "./context";
import { extract, isEmptyQuery, missingFamilies, readQuery } from "./people";
import { loadPeople } from "./people-queries";
import { getRequestChurch } from "@/lib/tenant/request";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;

// Saved filters -----------------------------------------------------------------

export async function saveFilter(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const name = (form.name ?? "").trim().slice(0, 80);
  const query = readQuery(form.query);
  if (!name) return fail("invalid", { name: "required" });
  if (isEmptyQuery(query)) return fail("invalid", { name: "criterionRequired" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("people_filters").insert({ organization_id: context.organizationId, name, query: query as unknown as Json }).select("id").maybeSingle();
  if (error) return error.code === "23505" ? fail("invalid", { name: "nameTaken" }) : failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function updateFilter(id: string, query: string): Promise<ActionResult> {
  const read = readQuery(query);
  if (!validId(id) || isEmptyQuery(read)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("people_filters").update({ query: read as unknown as Json }).eq("id", id).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id } : fail("notAllowed");
}

export async function deleteFilter(id: string): Promise<ActionResult> {
  if (!validId(id)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.from("people_filters").delete().eq("id", id).select("id").maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id } : fail("notAllowed");
}

/** The telephone numbers of an extraction, one per line, for a WhatsApp list. Written in the access log. */
export async function phonesOf(query: string, unsure: boolean): Promise<string[] | null> {
  const [context, church] = await Promise.all([staffContext(), getRequestChurch()]);
  if (!context.ok || !church) return null;
  const people = await loadPeople(context);
  if (!people) return null;
  const read = readQuery(query);
  const result = extract(people, read, todayIn(church.timeZone));
  const list = (unsure ? result.unsure : result.found).filter((person) => person.phone);
  const { data: branches, error } = await context.supabase.rpc("log_people_extract", { p_organization_id: context.organizationId, p_what: "phones", p_rows: list.length, p_query: read as unknown as Json });
  if (error) return null;
  return [...new Set(list.filter((person) => (branches ?? []).includes(person.branchId)).map((person) => person.phone!))];
}

// Families ----------------------------------------------------------------------

/** Creates every family the records call for, together or not at all. Worked out again here, never taken from the page. */
export async function createMissingFamilies(): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const people = await loadPeople(context);
  if (!people) return fail("failed");
  const plan = missingFamilies(people);
  if (plan.length === 0) return { ok: true };
  const { error } = await context.supabase.rpc("create_families", { p_organization_id: context.organizationId, p_plan: plan as unknown as Json });
  if (error) return failure(error);
  refresh();
  return { ok: true };
}

// Documents ---------------------------------------------------------------------

export async function addPersonFile(personId: string, name: string, data: string): Promise<ActionResult> {
  if (!validId(personId) || typeof data !== "string" || !/^data:(image\/jpeg|application\/pdf);base64,/.test(data)) return fail("invalid", { file: "fileType" });
  if (data.length > 2_800_000) return fail("invalid", { file: "fileTooLarge" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: id, error } = await context.supabase.rpc("add_person_file", { p_person: personId, p_name: String(name).slice(0, 120), p_data: data });
  if (error) return failure(error);
  refresh();
  return { ok: true, id };
}

/** The document itself, asked for only when somebody opens it. */
export async function readPersonFile(fileId: string): Promise<string | null> {
  if (!validId(fileId)) return null;
  const context = await staffContext();
  if (!context.ok) return null;
  const { data } = await context.supabase.from("person_files").select("data").eq("id", fileId).maybeSingle();
  return data?.data ?? null;
}

export async function removePersonFile(fileId: string): Promise<ActionResult> {
  if (!validId(fileId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("remove_person_file", { p_file: fileId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: fileId };
}

// Cards, wishes, requests -------------------------------------------------------

export async function renewCard(memberId: string): Promise<ActionResult> {
  if (!validId(memberId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("renew_member_card", { p_member: memberId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: memberId };
}

export async function markCelebration(personId: string, kind: string, occursOn: string, sent: boolean): Promise<ActionResult> {
  if (!validId(personId) || !(CELEBRATION_KINDS as readonly string[]).includes(kind) || !/^\d{4}-\d{2}-\d{2}$/.test(occursOn)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("mark_celebration", { p_person: personId, p_kind: kind, p_occurs_on: occursOn, p_sent: sent });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: personId };
}

export async function acknowledgeRequest(requestId: string): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("acknowledge_membership_request", { p_id: requestId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: requestId };
}

export async function refuseRequest(requestId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  const reason = (readForm(formData).reason ?? "").trim().slice(0, 200);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("refuse_membership_request", { p_id: requestId, p_reason: reason });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: requestId };
}

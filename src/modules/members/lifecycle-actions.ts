"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { writeRequestDetails } from "./request-details";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext, type Failure } from "./context";
import { fieldKey, IMPORT_MAX_ROWS, readImportSheet } from "./csv";
import { baptismSchema, decisionSchema, fieldDefinitionSchema, importSchema, restoreSchema } from "./schemas";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;

/** Staff record that a person asks to become a member. */
export async function recordApplication(personId: string): Promise<ActionResult> {
  if (!validId(personId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("membership_applications")
    .insert({ organization_id: context.organizationId, person_id: personId })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** The signed-in person asks to become a member (their own record, found by their login). */
export async function applyForMembership(): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: claims } = await context.supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return fail("signedOut");
  const { data: person } = await context.supabase
    .from("persons")
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("profile_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (!person) return fail("notAllowed");
  const { data, error } = await context.supabase
    .from("membership_applications")
    .insert({ organization_id: context.organizationId, person_id: person.id })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function withdrawApplication(applicationId: string): Promise<ActionResult> {
  if (!validId(applicationId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("membership_applications")
    .update({ status: "withdrawn" })
    .eq("id", applicationId)
    .eq("organization_id", context.organizationId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function decideApplication(applicationId: string, approve: boolean, formData: FormData): Promise<ActionResult> {
  if (!validId(applicationId)) return fail("invalid");
  const parsed = decisionSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("decide_membership_application", {
    p_application_id: applicationId,
    p_approve: approve,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: applicationId };
}

/** A request sent from the website: accept it (as a new member, or as the record it already is) or refuse it. */
export async function decideRequest(requestId: string, accept: boolean, personId: string | null): Promise<ActionResult> {
  if (!validId(requestId) || (personId !== null && !validId(personId))) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: person, error } = await context.supabase.rpc("decide_membership_request", { p_id: requestId, p_accept: accept, p_person_id: personId ?? undefined });
  if (error) return failure(error);
  refresh();
  // The rest of the form is written on the record. If a part is refused, the member exists all the same: the page says so.
  const complete = accept && person ? await writeRequestDetails(context, requestId, person, personId === null) : true;
  // The new member's record: the page then prepares the welcome message.
  return { ok: true, id: person ? `${person}${complete ? "" : "&incomplete=1"}` : requestId };
}

/** Creates the person's baptism record, or corrects the one they have. */
export async function saveBaptism(personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(personId)) return fail("invalid");
  const parsed = baptismSchema.safeParse(readForm(formData));
  if (!parsed.success || parsed.data.baptized_on === null) {
    return fail("invalid", parsed.success ? { baptized_on: "required" } : fieldErrors(parsed.error));
  }
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = { ...parsed.data, baptized_on: parsed.data.baptized_on };
  const existing = await context.supabase.from("baptisms").select("id").eq("person_id", personId).is("archived_at", null).maybeSingle();
  if (existing.error) return failure(existing.error);
  const saved = existing.data
    ? await context.supabase.from("baptisms").update(values).eq("id", existing.data.id).select("id").maybeSingle()
    : await context.supabase
        .from("baptisms")
        .insert({ organization_id: context.organizationId, person_id: personId, ...values })
        .select("id")
        .maybeSingle();
  if (saved.error) return failure(saved.error);
  refresh();
  return saved.data ? { ok: true, id: saved.data.id } : fail("notAllowed");
}

export async function restoreMember(memberId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(memberId)) return fail("invalid");
  const parsed = restoreSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("restore_member", {
    p_member_id: memberId,
    p_reason: parsed.data.reason ?? undefined,
    p_effective_on: parsed.data.effective_on ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: memberId };
}

export async function createFieldDefinition(formData: FormData): Promise<ActionResult> {
  const parsed = fieldDefinitionSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { label_fr, label_en, field_type, options } = parsed.data;
  const { data, error } = await context.supabase
    .from("person_field_definitions")
    .insert({
      organization_id: context.organizationId,
      key: fieldKey(label_fr),
      label: label_en ? { fr: label_fr, en: label_en } : { fr: label_fr },
      field_type,
      options: field_type === "choice" ? options : [],
    })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function setFieldArchived(fieldId: string, archived: boolean): Promise<ActionResult> {
  if (!validId(fieldId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("person_field_definitions")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", fieldId)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  refresh();
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

/** Saves the extra fields of one person. Fields are named `cf_<key>` in the form; an empty one removes the value. */
export async function saveCustomFields(personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(personId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const [{ data: person }, { data: definitions }] = await Promise.all([
    context.supabase.from("persons").select("custom_fields").eq("id", personId).eq("organization_id", context.organizationId).maybeSingle(),
    context.supabase.from("person_field_definitions").select("key").eq("organization_id", context.organizationId).is("archived_at", null),
  ]);
  if (!person) return fail("notAllowed");
  const values: Record<string, string> = {};
  const current = person.custom_fields && typeof person.custom_fields === "object" && !Array.isArray(person.custom_fields) ? person.custom_fields : {};
  for (const [key, value] of Object.entries(current)) if (typeof value === "string") values[key] = value;
  const form = readForm(formData);
  for (const { key } of definitions ?? []) {
    const typed = (form[`cf_${key}`] ?? "").trim().slice(0, 300);
    if (typed) values[key] = typed;
    else delete values[key];
  }
  const saved = await context.supabase.from("persons").update({ custom_fields: values }).eq("id", personId).select("id").maybeSingle();
  if (saved.error) return failure(saved.error);
  refresh();
  return saved.data ? { ok: true, id: saved.data.id } : fail("notAllowed");
}

export interface ImportLine {
  /** Line of the file, the title line being 1. */
  line: number;
  name: string;
  outcome: "ready" | "created" | "duplicate" | "error";
  detail: string | null;
  memberNumber: string | null;
}
export type ImportResult =
  | { ok: true; checkedOnly: boolean; lines: ImportLine[]; unknownColumns: string[] }
  | (Failure & { problem?: "missingNames" | "tooMany" | "empty" });

/**
 * Checks (`confirm` false) or imports (`confirm` true) a member list. The file
 * is read here; the database decides line by line, under the user's own rights.
 */
export async function importMembers(confirm: boolean, formData: FormData): Promise<ImportResult> {
  const parsed = importSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const sheet = readImportSheet(parsed.data.csv);
  if (sheet.missingNames) return { ...fail("invalid"), problem: "missingNames" };
  if (sheet.rows.length === 0) return { ...fail("invalid"), problem: "empty" };
  if (sheet.rows.length > IMPORT_MAX_ROWS) return { ...fail("invalid"), problem: "tooMany" };
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { data, error } = await context.supabase.rpc("import_members", {
    p_organization_id: context.organizationId,
    p_branch_id: parsed.data.branch_id,
    p_rows: sheet.rows,
    p_dry_run: !confirm,
  });
  if (error) return failure(error);
  if (confirm) refresh();
  const outcomes = ["ready", "created", "duplicate", "error"] as const;
  return {
    ok: true,
    checkedOnly: !confirm,
    unknownColumns: sheet.unknown,
    lines: (data ?? []).map((row) => {
      const source = sheet.rows[row.line - 1] ?? {};
      return {
        line: row.line + 1,
        name: [source.last_name, source.first_name].filter(Boolean).join(" "),
        outcome: outcomes.find((outcome) => outcome === row.outcome) ?? "error",
        detail: row.detail,
        memberNumber: row.member_number,
      };
    }),
  };
}

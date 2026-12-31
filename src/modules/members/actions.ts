"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import type { Json } from "@/services/supabase/types";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "./context";
import { coherenceProblems, joinPhones } from "./coherence";
import { withWork } from "./model";
import { loadDefinitions, saveRecordDetails } from "./record-details";
import { withStreet } from "./street";
import { recordProblems } from "./record-fields";
import {
  memberStatusSchema,
  memberTransferSchema,
  registerMemberSchema,
  updateMemberSchema,
} from "./schemas";

/** What the registration form gets back when the person may already be on file. */
export interface DuplicateMatch {
  personId: string;
  name: string;
  phone: string | null;
  isMember: boolean;
  matchedOn: string;
}
export type RegisterResult = ActionResult | { ok: false; error: "duplicates"; duplicates: DuplicateMatch[] };

/** One day of margin: the church's date can be ahead of the server's. */
const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);

/**
 * Registers a new member: person record and member facet in one database
 * transaction. Possible duplicates (same phone, e-mail or names) are shown
 * first; the user registers anyway by confirming.
 */
export async function registerMember(formData: FormData): Promise<RegisterResult> {
  const phones = joinPhones(readForm(formData));
  if (Object.keys(phones.problems).length > 0) return fail("invalid", phones.problems);
  const form = withStreet(phones.form);
  const parsed = registerMemberSchema.safeParse(form);
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = parsed.data;
  const definitions = await loadDefinitions(context.supabase, context.organizationId);
  const problems = { ...coherenceProblems(form, tomorrow(), definitions.some((row) => row.key === "etat_civil")), ...recordProblems(form, definitions, tomorrow()) };
  if (Object.keys(problems).length > 0) return fail("invalid", problems);

  if (!values.confirm_new) {
    const { data: matches, error } = await context.supabase.rpc("person_duplicates", {
      p_organization_id: context.organizationId,
      p_first_name: values.first_name,
      p_last_name: values.last_name,
      p_phone: values.phone ?? undefined,
      p_email: values.email ?? undefined,
    });
    if (error) return failure(error);
    if (matches && matches.length > 0) {
      return {
        ok: false,
        error: "duplicates",
        duplicates: matches.map((match) => ({
          personId: match.person_id,
          name: `${match.last_name.toLocaleUpperCase("fr")} ${match.first_name}`,
          phone: match.phone,
          isMember: match.is_member,
          matchedOn: match.matched_on,
        })),
      };
    }
  }

  const { data, error } = await context.supabase.rpc("register_member", {
    p_organization_id: context.organizationId,
    p_branch_id: values.branch_id,
    p_first_name: values.first_name,
    p_last_name: values.last_name,
    p_other_names: values.other_names ?? undefined,
    p_gender: values.gender ?? undefined,
    p_date_of_birth: values.date_of_birth ?? undefined,
    p_phone: values.phone ?? undefined,
    p_email: values.email ?? undefined,
    p_address: values.address ?? undefined,
    p_preferred_locale: values.preferred_locale ?? undefined,
    p_status: values.status,
    p_joined_on: values.joined_on ?? undefined,
    p_first_visit_on: values.first_visit_on ?? undefined,
  });
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  // What register_member does not take is written on the new person afterwards.
  // If that is refused, the member exists all the same: the record opens for
  // completion instead of being registered twice.
  const incomplete = { ok: true, id: `${data}/edit?incomplete=1` } as const;
  const work = { situation_pro: values.situation_pro, profession: values.profession, activite: values.activite };
  const member = await context.supabase.from("members").select("person_id").eq("id", data).maybeSingle();
  if (!member.data) return incomplete;
  const person = await context.supabase.from("persons").select("custom_fields").eq("id", member.data.person_id).maybeSingle();
  const saved = await context.supabase
    .from("persons")
    .update({ ...(values.married_on ? { married_on: values.married_on } : {}), custom_fields: withWork(person.data?.custom_fields, work) as Json })
    .eq("id", member.data.person_id);
  const refused = saved.error ?? (await saveRecordDetails(context, member.data.person_id, form, definitions.map((row) => row.key)));
  if (refused) {
    console.error("[people] details", refused.code, refused.message);
    return incomplete;
  }
  return { ok: true, id: data };
}

/** Edits the person's details and the member's dates. Status and branch have their own actions. */
export async function updateMember(memberId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(memberId).success) return fail("invalid");
  const phones = joinPhones(readForm(formData));
  if (Object.keys(phones.problems).length > 0) return fail("invalid", phones.problems);
  const form = withStreet(phones.form);
  const parsed = updateMemberSchema.safeParse(form);
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const definitions = await loadDefinitions(context.supabase, context.organizationId);
  const problems = { ...coherenceProblems(form, tomorrow(), definitions.some((row) => row.key === "etat_civil")), ...recordProblems(form, definitions, tomorrow()) };
  if (Object.keys(problems).length > 0) return fail("invalid", problems);
  const { joined_on, first_visit_on, situation_pro, profession, activite, ...person } = parsed.data;

  // The member row first: it is the one the permission is checked on. A write
  // that matches no row was filtered out by row-level security.
  const member = await context.supabase
    .from("members")
    .update({ joined_on, first_visit_on })
    .eq("id", memberId)
    .eq("organization_id", context.organizationId)
    .select("id, person_id")
    .maybeSingle();
  if (member.error) return failure(member.error);
  if (!member.data) return fail("notAllowed");

  const current = await context.supabase.from("persons").select("custom_fields").eq("id", member.data.person_id).maybeSingle();
  if (current.error) return failure(current.error);
  const saved = await context.supabase
    .from("persons")
    .update({ ...person, custom_fields: withWork(current.data?.custom_fields, { situation_pro, profession, activite }) as Json })
    .eq("id", member.data.person_id)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (saved.error) return failure(saved.error);
  if (!saved.data) return fail("notAllowed");
  const refused = await saveRecordDetails(context, member.data.person_id, form, definitions.map((row) => row.key));
  if (refused) return failure(refused);
  refresh();
  return { ok: true, id: memberId };
}

export async function changeMemberStatus(memberId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(memberId).success) return fail("invalid");
  const parsed = memberStatusSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { error } = await context.supabase.rpc("set_member_status", {
    p_member_id: memberId,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason ?? undefined,
    p_effective_on: parsed.data.effective_on ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: memberId };
}

export async function transferMember(memberId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(memberId).success) return fail("invalid");
  const parsed = memberTransferSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { error } = await context.supabase.rpc("transfer_member", {
    p_member_id: memberId,
    p_branch_id: parsed.data.branch_id,
    p_reason: parsed.data.reason ?? undefined,
    p_effective_on: parsed.data.effective_on ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: memberId };
}

/** Archives (or restores) a member. Nothing is deleted. */
export async function setMemberArchived(memberId: string, archived: boolean): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(memberId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;

  const result = await context.supabase
    .from("members")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", memberId)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (result.error) return failure(result.error);
  if (!result.data) return fail("notAllowed");
  refresh();
  return { ok: true, id: memberId };
}

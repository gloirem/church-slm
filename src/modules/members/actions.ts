"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "./context";
import {
  convertPersonSchema,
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

/**
 * Registers a new member: person record and member facet in one database
 * transaction. Possible duplicates (same phone, e-mail or names) are shown
 * first; the user registers anyway by confirming.
 */
export async function registerMember(formData: FormData): Promise<RegisterResult> {
  const parsed = registerMemberSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = parsed.data;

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
  // The wedding date is not a parameter of register_member: it is written on the new person afterwards.
  if (values.married_on) {
    const member = await context.supabase.from("members").select("person_id").eq("id", data).maybeSingle();
    if (member.data) await context.supabase.from("persons").update({ married_on: values.married_on }).eq("id", member.data.person_id);
  }
  return { ok: true, id: data };
}

/** Makes a member of a person already on file (a visitor or a contact). */
export async function convertPerson(formData: FormData): Promise<ActionResult> {
  const parsed = convertPersonSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { data, error } = await context.supabase.rpc("register_member", {
    p_organization_id: context.organizationId,
    p_branch_id: parsed.data.branch_id,
    p_person_id: parsed.data.person_id,
    p_status: parsed.data.status,
    p_joined_on: parsed.data.joined_on ?? undefined,
  });
  if (error) return failure(error);
  return data ? { ok: true, id: data } : fail("notAllowed");
}

/** Edits the person's details and the member's dates. Status and branch have their own actions. */
export async function updateMember(memberId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(memberId).success) return fail("invalid");
  const parsed = updateMemberSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { joined_on, first_visit_on, ...person } = parsed.data;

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

  const saved = await context.supabase
    .from("persons")
    .update(person)
    .eq("id", member.data.person_id)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (saved.error) return failure(saved.error);
  if (!saved.data) return fail("notAllowed");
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

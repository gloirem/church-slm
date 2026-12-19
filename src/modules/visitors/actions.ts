"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import type { RegisterResult } from "@/modules/members/actions";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { assignSchema, becomeMemberSchema, closeSchema, contactSchema, registerVisitorSchema, stageSchema } from "./schemas";

/**
 * Registers a first-time visitor and opens their journey at the first stage.
 * A person who may already be on file is shown first, as for members.
 */
export async function registerVisitor(formData: FormData): Promise<RegisterResult> {
  const parsed = registerVisitorSchema.safeParse(readForm(formData));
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

  const { data, error } = await context.supabase.rpc("register_visitor", {
    p_organization_id: context.organizationId,
    p_branch_id: values.branch_id,
    p_first_name: values.first_name,
    p_last_name: values.last_name,
    p_other_names: values.other_names ?? undefined,
    p_gender: values.gender ?? undefined,
    p_phone: values.phone ?? undefined,
    p_email: values.email ?? undefined,
    p_address: values.address ?? undefined,
    p_preferred_locale: values.preferred_locale ?? undefined,
    p_first_visit_on: values.first_visit_on ?? undefined,
    p_source: values.source ?? undefined,
    p_assigned_profile_id: values.assigned_profile_id ?? undefined,
  });
  if (error) return failure(error);
  return data ? { ok: true, id: data } : fail("notAllowed");
}

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;

export async function assignFollowup(followupId: string, formData: FormData): Promise<ActionResult> {
  const parsed = assignSchema.safeParse(readForm(formData));
  if (!validId(followupId) || !parsed.success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("assign_followup", {
    p_followup_id: followupId,
    p_profile_id: parsed.data.profile_id ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: followupId };
}

export async function advanceFollowup(followupId: string, formData: FormData): Promise<ActionResult> {
  const parsed = stageSchema.safeParse(readForm(formData));
  if (!validId(followupId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("advance_followup", {
    p_followup_id: followupId,
    p_stage_id: parsed.data.stage_id,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: followupId };
}

export async function logContact(followupId: string, formData: FormData): Promise<ActionResult> {
  const parsed = contactSchema.safeParse(readForm(formData));
  if (!validId(followupId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("log_followup_contact", {
    p_followup_id: followupId,
    p_kind: parsed.data.kind,
    p_note: parsed.data.note ?? undefined,
    p_contacted_on: parsed.data.contacted_on ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: followupId };
}

export async function closeFollowup(followupId: string, formData: FormData): Promise<ActionResult> {
  const parsed = closeSchema.safeParse(readForm(formData));
  if (!validId(followupId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("close_followup", {
    p_followup_id: followupId,
    p_outcome: parsed.data.outcome,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: followupId };
}

/** Makes a member of the visitor: same person record, a member number, and the journey moves on by itself. */
export async function becomeMember(personId: string, branchId: string, formData: FormData): Promise<ActionResult> {
  const parsed = becomeMemberSchema.safeParse(readForm(formData));
  if (!validId(personId) || !validId(branchId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("register_member", {
    p_organization_id: context.organizationId,
    p_branch_id: branchId,
    p_person_id: personId,
    p_status: "active",
    p_joined_on: parsed.data.joined_on ?? undefined,
  });
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id: data };
}

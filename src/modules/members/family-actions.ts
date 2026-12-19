"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "./context";
import { householdEditSchema, householdMemberSchema, householdSchema, relationshipSchema } from "./schemas";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;

export async function createHousehold(formData: FormData): Promise<ActionResult> {
  const parsed = householdSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("households")
    .insert({ organization_id: context.organizationId, ...parsed.data })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  return data ? { ok: true, id: data.id } : fail("notAllowed");
}

export async function updateHousehold(householdId: string, formData: FormData): Promise<ActionResult> {
  const parsed = householdEditSchema.safeParse(readForm(formData));
  if (!validId(householdId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("households")
    .update(parsed.data)
    .eq("id", householdId)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id: householdId };
}

/** Puts a person in the household with a role (or changes their role). */
export async function setHouseholdMember(householdId: string, formData: FormData): Promise<ActionResult> {
  const parsed = householdMemberSchema.safeParse(readForm(formData));
  if (!validId(householdId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("persons")
    .update({ household_id: householdId, household_role: parsed.data.household_role })
    .eq("id", parsed.data.person_id)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id: householdId };
}

export async function removeHouseholdMember(personId: string): Promise<ActionResult> {
  if (!validId(personId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("persons")
    .update({ household_id: null, household_role: null })
    .eq("id", personId)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id: personId };
}

export async function addRelationship(personId: string, formData: FormData): Promise<ActionResult> {
  const parsed = relationshipSchema.safeParse(readForm(formData));
  if (!validId(personId)) return fail("invalid");
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const values = parsed.data;
  const { data, error } = await context.supabase
    .from("person_relationships")
    .insert({
      organization_id: context.organizationId,
      person_id: personId,
      related_person_id: values.related_person_id,
      related_name: values.related_person_id ? null : values.related_name,
      related_phone: values.related_person_id ? null : values.related_phone,
      kind: values.kind,
      is_emergency_contact: values.is_emergency_contact,
      is_authorized_guardian: values.is_authorized_guardian,
      note: values.note,
    })
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id: data.id };
}

export async function archiveRelationship(relationshipId: string): Promise<ActionResult> {
  if (!validId(relationshipId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase
    .from("person_relationships")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", relationshipId)
    .eq("organization_id", context.organizationId)
    .select("id")
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return fail("notAllowed");
  refresh();
  return { ok: true, id: relationshipId };
}

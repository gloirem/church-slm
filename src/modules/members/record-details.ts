import "server-only";
import type { Json } from "@/services/supabase/types";
import type { MembersAccess } from "./access";
import type { staffContext } from "./context";
import { FAMILY_STATUSES } from "./people";
import { fieldName, familyName, MARRIED, readChildren, sameName, withFormFields, type FormField } from "./record-fields";
import { loadExtraFields } from "./queries";

type Client = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;

export interface RecordForm {
  fields: FormField[];
  households: { id: string; name: string }[];
  /** Null when this person may not place somebody in a department. */
  departments: { id: string; name: string; member: boolean; duty: string }[] | null;
  /** What is already on file, for the edit form. */
  spouse: string | null;
  children: string[];
  baptizedOn: string | null;
  householdId: string | null;
}

/** The church's own fields with their type, for the server action. */
export async function loadDefinitions(supabase: Client["supabase"], organizationId: string) {
  const { data } = await supabase.from("person_field_definitions").select("key, field_type, options").eq("organization_id", organizationId).is("archived_at", null);
  return (data ?? []).map((row) => ({ key: row.key, type: row.field_type, options: Array.isArray(row.options) ? row.options.filter((option): option is string => typeof option === "string") : [] }));
}

/** Everything the full member form offers to choose from, and what is already on file for `personId`. */
export async function loadRecordForm(access: MembersAccess, locale: string, personId?: string): Promise<RecordForm> {
  const empty: RecordForm = { fields: [], households: [], departments: null, spouse: null, children: [], baptizedOn: null, householdId: null };
  const { supabase, organizationId } = access;
  if (!supabase || !organizationId) return empty;
  const placesPeople = access.can("ministries.manage");
  const [extra, definitions, households, ministries, memberships, links, baptism, person] = await Promise.all([
    loadExtraFields(access, locale),
    loadDefinitions(supabase, organizationId),
    supabase.from("households").select("id, name").eq("organization_id", organizationId).order("name").limit(1000),
    placesPeople ? supabase.from("ministries").select("id, name").eq("organization_id", organizationId).eq("status", "active").order("name") : null,
    placesPeople && personId ? supabase.from("ministry_members").select("ministry_id, skills").eq("person_id", personId).is("left_on", null) : null,
    personId
      ? supabase
          .from("person_relationships")
          .select("kind, person_id, related_person_id, related_name")
          .or(`person_id.eq.${personId},related_person_id.eq.${personId}`)
          .in("kind", ["spouse", "parent", "child"])
          .is("archived_at", null)
      : null,
    personId ? supabase.from("baptisms").select("baptized_on").eq("person_id", personId).is("archived_at", null).maybeSingle() : null,
    personId ? supabase.from("persons").select("household_id").eq("id", personId).maybeSingle() : null,
  ]);
  const rows = links?.data ?? [];
  const otherId = (row: (typeof rows)[number]) => (row.person_id === personId ? row.related_person_id : row.person_id);
  const ids = [...new Set(rows.map(otherId).filter((id): id is string => Boolean(id)))];
  const { data: people } = ids.length > 0 ? await supabase.from("persons").select("id, first_name, last_name, other_names").in("id", ids) : { data: [] };
  const names = new Map((people ?? []).map((row) => [row.id, [row.last_name, row.other_names, row.first_name].filter(Boolean).join(" ")]));
  const other = (row: (typeof rows)[number]) => names.get(otherId(row) ?? "") ?? (row.person_id === personId ? row.related_name : null);
  const spouse = rows.find((row) => row.kind === "spouse");
  // "X is the person's <kind>": a child is either linked from the child's side as "parent" or from this side as "child".
  const children = rows.filter((row) => (row.kind === "parent" ? row.person_id !== personId : row.kind === "child" && row.person_id === personId));
  const labels = new Map(extra.map((field) => [field.key, field]));
  return {
    fields: definitions.map((row) => ({ ...row, label: labels.get(row.key)?.label ?? row.key, answers: labels.get(row.key)?.answers ?? [] })),
    households: households.data ?? [],
    departments: ministries?.data?.map((row) => {
      const held = memberships?.data?.find((membership) => membership.ministry_id === row.id);
      return { ...row, member: Boolean(held), duty: held?.skills ?? "" };
    }) ?? null,
    spouse: spouse ? other(spouse) : null,
    children: children.map(other).filter((name): name is string => Boolean(name)),
    baptizedOn: baptism?.data?.baptized_on ?? null,
    householdId: person?.data?.household_id ?? null,
  };
}

/**
 * Saves what the full form adds to the person: the church's fields, the
 * baptism, the spouse, the children, the family and the departments. Every step
 * can be repeated without writing anything twice. Returns the first refusal.
 */
export async function saveRecordDetails(context: Client, personId: string, form: Record<string, string>, keys: string[]): Promise<{ code?: string; message?: string } | null> {
  const { supabase, organizationId } = context;
  const { data: person, error } = await supabase
    .from("persons")
    .select("first_name, last_name, other_names, gender, custom_fields, household_id, household_role, primary_branch_id")
    .eq("id", personId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error || !person) return error ?? { code: "42501" };
  const text = (name: string, max = 160) => (form[name] ?? "").trim().slice(0, max);
  const current = person.custom_fields && typeof person.custom_fields === "object" && !Array.isArray(person.custom_fields) ? (person.custom_fields as Record<string, unknown>) : {};
  const fields = withFormFields(current, form, keys);
  if (JSON.stringify(fields) !== JSON.stringify(current)) {
    const saved = await supabase.from("persons").update({ custom_fields: fields as Json }).eq("id", personId).select("id").maybeSingle();
    if (saved.error || !saved.data) return saved.error ?? { code: "42501" };
  }

  const baptizedOn = text("baptized_on");
  if (baptizedOn) {
    const held = await supabase.from("baptisms").select("id, baptized_on").eq("person_id", personId).is("archived_at", null).maybeSingle();
    if (held.error) return held.error;
    if (held.data?.baptized_on !== baptizedOn) {
      const saved = held.data
        ? await supabase.from("baptisms").update({ baptized_on: baptizedOn }).eq("id", held.data.id).select("id").maybeSingle()
        : await supabase.from("baptisms").insert({ organization_id: organizationId, person_id: personId, baptized_on: baptizedOn, note: text(fieldName("forme_bapteme")) || null }).select("id").maybeSingle();
      if (saved.error || !saved.data) return saved.error ?? { code: "42501" };
    }
  }

  // Spouse: linked to their own record when the names match exactly one person, otherwise kept as a name.
  const spouse = { last: text("spouse_last", 80), other: text("spouse_other", 80) || null, first: text("spouse_first", 80) };
  let spouseHousehold: string | null = null;
  if (spouse.last || spouse.first) {
    const linked = await supabase.from("person_relationships").select("id").or(`person_id.eq.${personId},related_person_id.eq.${personId}`).eq("kind", "spouse").is("archived_at", null).limit(1);
    if (linked.error) return linked.error;
    if ((linked.data ?? []).length === 0) {
      const { data: namesakes } = await supabase.from("persons").select("id, first_name, last_name, other_names, household_id").eq("organization_id", organizationId).is("archived_at", null).ilike("last_name", spouse.last.replace(/[%_\\]/g, "")).neq("id", personId).limit(50);
      const matches = (namesakes ?? []).filter((row) => sameName(row.last_name, spouse.last) && sameName(row.first_name, spouse.first) && (!spouse.other || !row.other_names || sameName(row.other_names, spouse.other)));
      const match = matches.length === 1 ? matches[0] : undefined;
      spouseHousehold = match?.household_id ?? null;
      const saved = await supabase
        .from("person_relationships")
        .insert({
          organization_id: organizationId,
          person_id: personId,
          related_person_id: match?.id ?? null,
          related_name: match ? null : [spouse.first, spouse.last, spouse.other].filter(Boolean).join(" ").slice(0, 160),
          related_phone: match ? null : text(fieldName("tel_conjoint"), 32) || null,
          kind: "spouse",
        })
        .select("id")
        .maybeSingle();
      if (saved.error || !saved.data) return saved.error ?? { code: "42501" };
    }
  }

  // Family: the one chosen; otherwise the spouse's, the one of the same name, or a new one named after the husband.
  const children = readChildren(form, person.last_name);
  let household = person.household_id;
  if (form.household_id !== undefined && form.household_id !== (household ?? "")) {
    household = form.household_id || null;
  } else if (!household && (FAMILY_STATUSES.includes(String(fields.etat_civil ?? "")) || children.length > 0)) {
    const self = { last: person.last_name, other: person.other_names, first: person.first_name };
    const name = familyName(person.gender === "female" && spouse.last ? spouse : self);
    household = spouseHousehold;
    if (!household) {
      const { data: same } = await supabase.from("households").select("id").eq("organization_id", organizationId).ilike("name", name.replace(/[%_\\]/g, "")).limit(1);
      household = same?.[0]?.id ?? null;
    }
    if (!household && person.primary_branch_id) {
      const created = await supabase.from("households").insert({ organization_id: organizationId, branch_id: person.primary_branch_id, name }).select("id").maybeSingle();
      if (created.error || !created.data) return created.error ?? { code: "42501" };
      household = created.data.id;
    }
  }
  if (household !== person.household_id) {
    const role = household === null ? null : fields.etat_civil === MARRIED && person.gender === "female" ? "spouse" : fields.etat_civil === MARRIED || children.length > 0 ? "head" : (person.household_role ?? "other");
    const saved = await supabase.from("persons").update({ household_id: household, household_role: role }).eq("id", personId).select("id").maybeSingle();
    if (saved.error || !saved.data) return saved.error ?? { code: "42501" };
  }

  if (children.length > 0) {
    const { data: links } = await supabase.from("person_relationships").select("person_id").eq("related_person_id", personId).eq("kind", "parent").is("archived_at", null);
    const ids = (links ?? []).map((row) => row.person_id);
    const { data: already } = ids.length > 0 ? await supabase.from("persons").select("first_name, last_name").in("id", ids) : { data: [] };
    for (const child of children) {
      if ((already ?? []).some((row) => sameName(row.first_name, child.first) && sameName(row.last_name, child.last))) continue;
      const created = await supabase
        .from("persons")
        .insert({
          organization_id: organizationId,
          primary_branch_id: person.primary_branch_id,
          person_type: "contact",
          first_name: child.first,
          last_name: child.last,
          other_names: child.other,
          gender: child.gender,
          date_of_birth: child.born,
          household_id: household,
          household_role: household ? "child" : null,
        })
        .select("id")
        .maybeSingle();
      if (created.error || !created.data) return created.error ?? { code: "42501" };
      const linked = await supabase.from("person_relationships").insert({ organization_id: organizationId, person_id: created.data.id, related_person_id: personId, kind: "parent" }).select("id").maybeSingle();
      if (linked.error || !linked.data) return linked.error ?? { code: "42501" };
    }
  }

  if (form.departments_shown === "1") {
    const { data: held, error: refused } = await supabase.from("ministry_members").select("ministry_id, role, skills, availability").eq("person_id", personId).is("left_on", null);
    if (refused) return refused;
    const offered = Object.keys(form).flatMap((name) => /^dep_duty_([0-9a-f-]{36})$/.exec(name)?.[1] ?? []);
    for (const id of offered) {
      const membership = (held ?? []).find((row) => row.ministry_id === id);
      const wanted = form[`dep_${id}`] === "on";
      if (!wanted) {
        if (!membership) continue;
        const removed = await supabase.rpc("ministry_remove_member", { p_ministry: id, p_person: personId, p_reason: "" });
        if (removed.error) return removed.error;
        continue;
      }
      if (!membership) {
        const added = await supabase.rpc("ministry_set_member", { p_ministry: id, p_person: personId, p_role: "member" });
        if (added.error) return added.error;
      }
      const duty = text(`dep_duty_${id}`, 300);
      if (duty !== (membership?.skills ?? "")) {
        const noted = await supabase.rpc("ministry_member_details", { p_ministry: id, p_person: personId, p_skills: duty, p_availability: membership?.availability ?? "" });
        if (noted.error) return noted.error;
      }
    }
  }
  return null;
}

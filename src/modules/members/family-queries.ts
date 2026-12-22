import "server-only";
import type { MembersAccess } from "./access";
import { displayName, PAGE_SIZE } from "./model";

type PersonLite = { id: string; first_name: string; last_name: string; other_names: string | null };
const nameOf = (person: PersonLite) =>
  displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names });

export interface HouseholdPerson {
  id: string;
  first_name: string;
  last_name: string;
  role: string | null;
  type: string;
  member_id: string | null;
}

/** Families with the names of their people, 50 a page; a search finds the family or anyone in it. */
export async function loadHouseholdDirectory(access: MembersAccess, search: string, page: number, branchId: string | null) {
  if (!access.supabase || !access.organizationId) return { rows: [], total: 0, failed: false };
  const { data, error } = await access.supabase.rpc("household_directory", {
    p_organization_id: access.organizationId,
    p_search: search || undefined,
    p_branch_id: branchId ?? undefined,
    p_limit: 50,
    p_offset: (page - 1) * 50,
  });
  if (error) {
    console.error("[households]", error.code, error.message);
    return { rows: [], total: 0, failed: true };
  }
  return {
    rows: (data ?? []).map((row) => ({ ...row, people: (Array.isArray(row.people) ? row.people : []) as unknown as HouseholdPerson[] })),
    total: Number(data?.[0]?.total_count ?? 0),
    failed: false,
  };
}

export async function loadHouseholds(access: MembersAccess, search: string, page: number) {
  if (!access.supabase || !access.organizationId) return { rows: [], total: 0, failed: false };
  const { data, error } = await access.supabase.rpc("search_households", {
    p_organization_id: access.organizationId,
    p_search: search || undefined,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error) {
    console.error("[households]", error.code, error.message);
    return { rows: [], total: 0, failed: true };
  }
  return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0), failed: false };
}

export async function loadHousehold(access: MembersAccess, householdId: string, search: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { data: household } = await access.supabase
    .from("households")
    .select("*")
    .eq("id", householdId)
    .eq("organization_id", access.organizationId)
    .maybeSingle();
  if (!household) return null;
  const [{ data: people }, found] = await Promise.all([
    access.supabase
      .from("persons")
      .select("id, first_name, last_name, other_names, phone, person_type, household_role")
      .eq("household_id", householdId)
      .is("archived_at", null)
      .order("last_name"),
    search.length >= 2
      ? access.supabase.rpc("search_persons", { p_organization_id: access.organizationId, p_search: search })
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const ids = (people ?? []).map((person) => person.id);
  const { data: members } = ids.length
    ? await access.supabase.from("members").select("id, person_id, member_number").in("person_id", ids)
    : { data: [] };
  return {
    household,
    people: (people ?? []).map((person) => ({
      ...person,
      name: nameOf(person),
      member: (members ?? []).find((member) => member.person_id === person.id) ?? null,
    })),
    // People found by the search who are not already in this household.
    candidates: (found.data ?? [])
      .filter((person) => person.household_id !== householdId)
      .map((person) => ({ id: person.person_id, name: nameOf({ ...person, id: person.person_id }), phone: person.phone, elsewhere: person.household_id !== null })),
  };
}

/** A person's household and family links, in both directions. */
export async function loadFamily(access: MembersAccess, personId: string, householdId: string | null) {
  if (!access.supabase || !access.organizationId) return { household: null, housemates: [], links: [] };
  const [{ data: household }, { data: housemates }, { data: links }] = await Promise.all([
    householdId
      ? access.supabase.from("households").select("id, name").eq("id", householdId).maybeSingle()
      : Promise.resolve({ data: null }),
    householdId
      ? access.supabase
          .from("persons")
          .select("id, first_name, last_name, other_names")
          .eq("household_id", householdId)
          .neq("id", personId)
          .is("archived_at", null)
      : Promise.resolve({ data: [] as PersonLite[] }),
    access.supabase
      .from("person_relationships")
      .select("id, person_id, related_person_id, related_name, related_phone, kind, is_emergency_contact, is_authorized_guardian, note")
      .or(`person_id.eq.${personId},related_person_id.eq.${personId}`)
      .is("archived_at", null)
      .order("created_at"),
  ]);
  const otherIds = [...new Set((links ?? []).map((link) => (link.person_id === personId ? link.related_person_id : link.person_id)).filter((id): id is string => Boolean(id)))];
  const { data: others } = otherIds.length
    ? await access.supabase.from("persons").select("id, first_name, last_name, other_names, phone").in("id", otherIds)
    : { data: [] };
  return {
    household: household ?? null,
    housemates: (housemates ?? []).map((person) => ({ id: person.id, name: nameOf(person) })),
    links: (links ?? []).map((link) => {
      const own = link.person_id === personId;
      const other = (others ?? []).find((person) => person.id === (own ? link.related_person_id : link.person_id));
      return {
        id: link.id,
        /** True when the link was recorded on this person's record (it can be archived from here). */
        own,
        kind: link.kind,
        // A person the reader may not see stays unnamed.
        name: other ? nameOf(other) : (link.related_name ?? null),
        phone: other?.phone ?? link.related_phone ?? null,
        emergency: own && link.is_emergency_contact,
        guardian: own && link.is_authorized_guardian,
        note: own ? link.note : null,
      };
    }),
  };
}

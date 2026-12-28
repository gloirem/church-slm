import "server-only";
import type { MembersAccess } from "./access";
import { readQuery, type PeopleQuery, type Person } from "./people";

/** Members and visitors in the local churches the reader may see. Null when the database refused or failed. */
export async function loadPeople(access: Pick<MembersAccess, "supabase" | "organizationId">): Promise<Person[] | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data, error } = await access.supabase.rpc("people_sheet", { p_organization_id: access.organizationId });
  if (error) {
    console.error("[people sheet]", error.code, error.message);
    return null;
  }
  return (Array.isArray(data) ? data : []) as unknown as Person[];
}

export interface SavedFilter {
  id: string;
  name: string;
  query: PeopleQuery;
}

export async function loadFilters(access: MembersAccess): Promise<SavedFilter[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("people_filters").select("id, name, query").eq("organization_id", access.organizationId).order("name");
  return (data ?? []).map((row) => ({ id: row.id, name: row.name, query: readQuery(row.query) }));
}

export interface PersonFile {
  id: string;
  name: string;
  added: string;
  by: string | null;
}

/** Documents on a person's record, without their contents. */
export async function loadPersonFiles(access: MembersAccess, personId: string): Promise<PersonFile[]> {
  if (!access.supabase) return [];
  const { data } = await access.supabase.from("person_files").select("id, name, created_at, added_by_name").eq("person_id", personId).order("created_at");
  return (data ?? []).map((row) => ({ id: row.id, name: row.name, added: row.created_at, by: row.added_by_name }));
}

/** What is still to fill in on one member's record. */
export async function loadMissing(access: MembersAccess, memberId: string, memberNumber: string): Promise<string[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("member_directory", { p_organization_id: access.organizationId, p_search: memberNumber, p_limit: 20 });
  return data?.find((row) => row.member_id === memberId)?.missing ?? [];
}

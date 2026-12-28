import "server-only";
import type { MembersAccess } from "./access";
import {
  isFilterField,
  isMemberStatus,
  MEMBER_STATUSES,
  PAGE_SIZE,
  WORK_KEYS,
  type DirectoryQuery,
  type MemberListItem,
  type MemberStatus,
} from "./model";

export interface Directory {
  rows: MemberListItem[];
  total: number;
  /** Members per status in the user's scope, archived ones left out. `null` = could not be read. */
  counts: Record<MemberStatus, number> | null;
  /** True when the database refused or failed: the screen says so instead of showing "no members". */
  failed: boolean;
}

const EMPTY: Directory = { rows: [], total: 0, counts: null, failed: false };

export async function loadDirectory(access: MembersAccess, query: DirectoryQuery): Promise<Directory> {
  if (!access.supabase || !access.organizationId) return EMPTY;
  const [list, counts] = await Promise.all([
    access.supabase.rpc("member_directory", {
      p_organization_id: access.organizationId,
      p_search: query.search || undefined,
      p_branch_id: query.branchId ?? undefined,
      p_status: query.status ?? undefined,
      p_include_archived: query.archived,
      p_joined_from: query.joinedFrom ?? undefined,
      p_joined_to: query.joinedTo ?? undefined,
      p_gender: query.gender ?? undefined,
      p_age_min: query.ageMin ?? undefined,
      p_age_max: query.ageMax ?? undefined,
      p_fields: Object.keys(query.fields).length > 0 ? query.fields : undefined,
      p_incomplete: query.records === "incomplete" || undefined,
      p_complete: query.records === "complete" || undefined,
      p_department: query.department ?? undefined,
      p_limit: PAGE_SIZE,
      p_offset: (query.page - 1) * PAGE_SIZE,
    }),
    access.supabase.rpc("member_counts", {
      p_organization_id: access.organizationId,
      p_branch_id: query.branchId ?? undefined,
    }),
  ]);
  if (list.error) {
    console.error("[members]", list.error.code, list.error.message);
    return { ...EMPTY, failed: true };
  }
  const tally = Object.fromEntries(MEMBER_STATUSES.map((status) => [status, 0])) as Record<MemberStatus, number>;
  for (const row of counts.data ?? []) if (isMemberStatus(row.status)) tally[row.status] = Number(row.total);

  return {
    rows: (list.data ?? []).map((row) => ({
      memberId: row.member_id,
      personId: row.person_id,
      memberNumber: row.member_number,
      status: isMemberStatus(row.status) ? row.status : "inactive",
      branchId: row.branch_id,
      branchName: row.branch_name,
      firstName: row.first_name,
      lastName: row.last_name,
      otherNames: row.other_names,
      phone: row.phone,
      email: row.email,
      joinedOn: row.joined_on,
      archivedAt: row.archived_at,
      dateOfBirth: row.date_of_birth,
      householdId: row.household_id,
      householdName: row.household_name,
      photoPath: row.photo_path,
      extra: (row.extra ?? {}) as Record<string, string>,
      missing: row.missing ?? [],
    })),
    total: Number(list.data?.[0]?.total_count ?? 0),
    counts: counts.error ? null : tally,
    failed: false,
  };
}

export async function loadMember(access: MembersAccess, memberId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { data: member } = await access.supabase
    .from("members")
    .select("*")
    .eq("id", memberId)
    .eq("organization_id", access.organizationId)
    .maybeSingle();
  if (!member) return null;

  const [{ data: person }, { data: history }] = await Promise.all([
    access.supabase.from("persons").select("*").eq("id", member.person_id).maybeSingle(),
    access.supabase
      .from("member_status_history")
      .select("id, change_type, from_status, to_status, from_branch_id, branch_id, reason, effective_on, created_at")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (!person) return null;
  return { member, person, history: history ?? [] };
}

export type MemberRecord = NonNullable<Awaited<ReturnType<typeof loadMember>>>;


/**
 * Everyone in the register, as SLM App 7.5 counted them: members by status,
 * visitors, children kept in families, and families. Row-level security
 * decides what each count covers.
 */
export async function loadPeopleTotals(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const org = access.organizationId;
  const count = (query: PromiseLike<{ count: number | null; error: unknown }>) => Promise.resolve(query).then((result) => (result.error ? null : (result.count ?? 0)));
  const [visitors, children, households] = await Promise.all([
    count(access.supabase.from("persons").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("person_type", "visitor").is("archived_at", null)),
    count(access.supabase.from("persons").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("person_type", "contact").eq("household_role", "child").is("archived_at", null)),
    count(access.supabase.from("households").select("id", { count: "exact", head: true }).eq("organization_id", org)),
  ]);
  return { visitors, children, households };
}

/** Short-lived links to the members' photos on this page (the database decides who may see them). */
export async function photoLinks(access: MembersAccess, paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const wanted = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (!access.supabase || wanted.length === 0) return {};
  const { data } = await access.supabase.storage.from("member-photos").createSignedUrls(wanted, 600);
  return Object.fromEntries((data ?? []).filter((row) => row.signedUrl && row.path).map((row) => [row.path as string, row.signedUrl as string]));
}

export interface ExtraField {
  key: string;
  label: string;
  /** Answers already given, most frequent first. */
  answers: string[];
}

/** The church's extra fields with their labels, and the answers already given: to pick from, instead of guessing the spelling. */
export async function loadExtraFields(access: MembersAccess, locale: string, withAnswers = true): Promise<ExtraField[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data: rows } = await access.supabase.from("person_field_definitions").select("key, label").eq("organization_id", access.organizationId).is("archived_at", null).order("key");
  const fields = (rows ?? []).map((row) => {
    const label = row.label as Record<string, string> | null;
    return { key: row.key, label: label?.[locale] ?? label?.fr ?? row.key, answers: [] as string[] };
  });
  if (!withAnswers) return fields;
  const keys = [...new Set([...WORK_KEYS, ...fields.map((field) => field.key)])].filter(isFilterField);
  const { data } = await access.supabase.rpc("member_field_values", { p_organization_id: access.organizationId, p_keys: keys });
  const answers = new Map<string, string[]>();
  for (const row of data ?? []) answers.set(row.field, [...(answers.get(row.field) ?? []), row.answer]);
  const work = WORK_KEYS.filter((key) => !fields.some((field) => field.key === key)).map((key) => ({ key: key as string, label: "", answers: [] as string[] }));
  return [...work, ...fields].map((field) => ({ ...field, answers: answers.get(field.key) ?? [] }));
}

/** Departments in use, by name, for the filter of the register. */
export async function loadDepartmentNames(access: MembersAccess): Promise<{ id: string; name: string }[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("ministries").select("id, name").eq("organization_id", access.organizationId).eq("status", "active").order("name");
  return data ?? [];
}

/** How many members have a record with something missing. */
export async function countIncomplete(access: MembersAccess): Promise<number | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data, error } = await access.supabase.rpc("member_directory", { p_organization_id: access.organizationId, p_incomplete: true, p_limit: 1 });
  return error ? null : Number(data?.[0]?.total_count ?? 0);
}

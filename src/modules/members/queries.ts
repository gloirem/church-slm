import "server-only";
import type { MembersAccess } from "./access";
import {
  isMemberStatus,
  MEMBER_STATUSES,
  PAGE_SIZE,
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
    access.supabase.rpc("search_members", {
      p_organization_id: access.organizationId,
      p_search: query.search || undefined,
      p_branch_id: query.branchId ?? undefined,
      p_status: query.status ?? undefined,
      p_include_archived: query.archived,
      p_joined_from: query.joinedFrom ?? undefined,
      p_joined_to: query.joinedTo ?? undefined,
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

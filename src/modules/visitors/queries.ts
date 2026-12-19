import "server-only";
import type { Locale } from "@/i18n/config";
import type { MembersAccess } from "@/modules/members/access";
import { PAGE_SIZE } from "@/modules/members/model";
import { stageName, type Stage, type VisitorQuery } from "./model";

export async function loadStages(access: MembersAccess, locale: Locale): Promise<Stage[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("followup_stages")
    .select("id, sort_order, code, name, due_days")
    .eq("organization_id", access.organizationId)
    .is("archived_at", null)
    .order("sort_order");
  return (data ?? []).map((row) => ({
    id: row.id,
    order: row.sort_order,
    code: row.code,
    name: stageName(row.name, locale, row.code),
    dueDays: row.due_days,
  }));
}

export async function loadFollowups(access: MembersAccess, query: VisitorQuery) {
  const empty = { rows: [], total: 0, perStage: {} as Record<string, number>, overdue: 0, becameMembers: 0, outcomes: {} as Record<string, number>, failed: false };
  if (!access.supabase || !access.organizationId) return empty;
  const [list, summary] = await Promise.all([
    access.supabase.rpc("search_followups", {
      p_organization_id: access.organizationId,
      p_search: query.search || undefined,
      p_stage_id: query.stageId ?? undefined,
      p_status: query.status,
      p_mine: query.mine,
      p_limit: PAGE_SIZE,
      p_offset: (query.page - 1) * PAGE_SIZE,
    }),
    access.supabase.rpc("followup_summary", { p_organization_id: access.organizationId }),
  ]);
  if (list.error) {
    console.error("[visitors]", list.error.code, list.error.message);
    return { ...empty, failed: true };
  }
  const figures = { perStage: {} as Record<string, number>, overdue: 0, becameMembers: 0, outcomes: {} as Record<string, number> };
  for (const row of summary.data ?? []) {
    const total = Number(row.total);
    if (row.kind === "stage") figures.perStage[row.key] = total;
    else if (row.kind === "overdue") figures.overdue = total;
    else if (row.kind === "became_member") figures.becameMembers = total;
    else if (row.kind === "outcome") figures.outcomes[row.key] = total;
  }
  return { rows: list.data ?? [], total: Number(list.data?.[0]?.total_count ?? 0), ...figures, failed: false };
}

export async function loadFollowup(access: MembersAccess, followupId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { data: followup } = await access.supabase
    .from("followups")
    .select("*")
    .eq("id", followupId)
    .eq("organization_id", access.organizationId)
    .maybeSingle();
  if (!followup) return null;
  const [{ data: person }, { data: log }, { data: leaders }, { data: member }] = await Promise.all([
    access.supabase.from("persons").select("*").eq("id", followup.person_id).maybeSingle(),
    access.supabase
      .from("followup_contacts")
      .select("id, kind, from_stage_id, to_stage_id, note, contacted_on, actor_profile_id, created_at")
      .eq("followup_id", followupId)
      .order("created_at", { ascending: false })
      .limit(100),
    access.supabase.rpc("followup_leaders", { p_organization_id: access.organizationId, p_branch_id: followup.branch_id }),
    access.supabase.from("members").select("id, member_number").eq("person_id", followup.person_id).maybeSingle(),
  ]);
  if (!person) return null;
  return { followup, person, log: log ?? [], leaders: leaders ?? [], member: member ?? null };
}

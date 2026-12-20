import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { CampaignSummary, EvangelismDashboard, EvangelismTab } from "./model";

/** Everything the evangelism screens need for one tab, as far as this reader may see it. */
export async function loadEvangelism(access: MembersAccess, year: number, tab: EvangelismTab, responseId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId, userId } = access;
  const canView = access.can("evangelism.view");
  const canManage = access.can("evangelism.manage");
  const wants = (...tabs: EvangelismTab[]) => tabs.includes(tab);
  const { data: me } = await supabase.from("persons").select("id").eq("organization_id", organizationId).eq("profile_id", userId ?? "").is("archived_at", null).maybeSingle();
  const [dashboard, campaigns, responses, strategies, plans, settings, ministries] = await Promise.all([
    canView && wants("overview") ? supabase.rpc("evangelism_dashboard", { p_organization_id: organizationId, p_year: year }) : Promise.resolve({ data: null }),
    supabase.from("evangelism_campaigns").select("id, title, category, branch_id, starts_on, ends_on, status, minors_involved, location").eq("organization_id", organizationId).order("starts_on", { ascending: false }).limit(200),
    wants("followup", "field")
      ? supabase.from("gospel_responses").select("id, reference, branch_id, campaign_id, responded_on, place, requests, full_name, phone, email, channel, language, age_band, guardian_consent, consent_follow_up, consent_withdrawn_at, follow_up_status, worker_person_id, due_on, person_id, prayer_request, recorded_by, recorded_by_name, anonymised_at").eq("organization_id", organizationId).order("responded_on", { ascending: false }).limit(300)
      : Promise.resolve({ data: [] }),
    wants("strategy", "overview", "settings") ? supabase.from("evangelism_strategies").select("id, year, title, vision, objectives, target_reached, target_responses, target_followed, budget_usd, status, evaluation").eq("organization_id", organizationId).order("year", { ascending: false }) : Promise.resolve({ data: [] }),
    wants("strategy", "campaigns") ? supabase.from("evangelism_plans").select("id, strategy_id, branch_id, period, title, objectives, target_reached, target_responses, budget_usd, status").eq("organization_id", organizationId).order("period") : Promise.resolve({ data: [] }),
    wants("settings") ? supabase.from("evangelism_settings").select("first_contact_days, retention_months").eq("organization_id", organizationId).maybeSingle() : Promise.resolve({ data: null }),
    wants("field") ? supabase.from("campaign_locations").select("id, campaign_id, name").eq("organization_id", organizationId).order("name") : Promise.resolve({ data: [] }),
  ]);
  const [{ count: fieldCount, ids: fieldIds }, { count: assignedCount }, { count: myMissions }] = await Promise.all([
    supabase.rpc("evangelism_my_campaigns").then((result) => ({ count: (result.data ?? []).length, ids: (result.data ?? []) as string[] })),
    me ? supabase.from("gospel_responses").select("id", { count: "exact", head: true }).eq("worker_person_id", me.id) : Promise.resolve({ count: 0 }),
    me ? supabase.from("mission_participants").select("id", { count: "exact", head: true }).eq("person_id", me.id) : Promise.resolve({ count: 0 }),
  ]);
  const selected = responseId ? (responses.data ?? []).find((row) => row.id === responseId) ?? null : null;
  const [interactions, referrals, workers] = await Promise.all([
    selected ? supabase.from("follow_up_interactions").select("id, kind, happened_on, outcome, notes, next_on, by_name").eq("response_id", selected.id).order("happened_on") : Promise.resolve({ data: [] }),
    selected ? supabase.from("discipleship_referrals").select("id, target, target_label, status, by_name, created_at").eq("response_id", selected.id).order("created_at") : Promise.resolve({ data: [] }),
    canManage && wants("followup") ? supabase.rpc("evangelism_workers", { p_organization_id: organizationId }) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  return {
    me: me?.id ?? null,
    fieldCount: fieldCount ?? 0,
    fieldIds: new Set(fieldIds),
    assignedCount: assignedCount ?? 0,
    myMissions: myMissions ?? 0,
    canView,
    canManage,
    canApprove: access.can("evangelism.approve"),
    dashboard: (dashboard.data ?? null) as unknown as EvangelismDashboard | null,
    campaigns: campaigns.data ?? [],
    responses: responses.data ?? [],
    selected,
    interactions: interactions.data ?? [],
    referrals: referrals.data ?? [],
    workers: workers.data ?? [],
    strategies: strategies.data ?? [],
    plans: plans.data ?? [],
    settings: settings.data,
    locations: ministries.data ?? [],
  };
}

/** One campaign with its places, teams, field work, reports, money and approval history. */
export async function loadCampaign(access: MembersAccess, campaignId: string, personQuery: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: campaign } = await supabase.from("evangelism_campaigns").select("*").eq("id", campaignId).maybeSingle();
  if (!campaign) return null;
  const [locations, assignments, activities, reports, approvals, summary, ministries, people, plans] = await Promise.all([
    supabase.from("campaign_locations").select("id, name, area, notes").eq("campaign_id", campaignId).order("name"),
    supabase.from("evangelism_assignments").select("id, ministry_id, person_id, location_id, on_date, responsibility, is_leader").eq("campaign_id", campaignId).order("on_date", { nullsFirst: true }),
    supabase.from("outreach_activities").select("id, location_id, activity_on, people_reached, prayers, info_requests, decisions, team_present, notes, needs_pastor, reported_by_name").eq("campaign_id", campaignId).order("activity_on", { ascending: false }).limit(100),
    supabase.from("campaign_reports").select("id, kind, report_on, summary, challenges, expenditure_usd, by_name").eq("campaign_id", campaignId).order("report_on", { ascending: false }),
    supabase.from("evangelism_approvals").select("id, decision, note, actor_name, created_at").eq("object_id", campaignId).order("created_at"),
    supabase.rpc("campaign_summary", { p_campaign: campaignId }),
    supabase.from("ministries").select("id, name").eq("organization_id", organizationId).eq("status", "active").order("name"),
    personQuery.trim().length >= 2 ? supabase.rpc("evangelism_people", { p_organization_id: organizationId, p_query: personQuery.trim().slice(0, 60) }) : Promise.resolve({ data: [] }),
    supabase.from("evangelism_plans").select("id, title, period").eq("organization_id", organizationId).order("period"),
  ]);
  const personIds = [...new Set([campaign.pastor_person_id, campaign.coordinator_person_id, ...(assignments.data ?? []).map((row) => row.person_id)].filter((id): id is string => Boolean(id)))];
  const { data: persons } = personIds.length ? await supabase.rpc("evangelism_person_names", { p_organization_id: organizationId, p_ids: personIds }) : { data: [] as { id: string; name: string }[] };
  return {
    campaign,
    locations: locations.data ?? [],
    assignments: assignments.data ?? [],
    activities: activities.data ?? [],
    reports: reports.data ?? [],
    approvals: approvals.data ?? [],
    summary: (summary.data ?? null) as unknown as CampaignSummary | null,
    ministries: ministries.data ?? [],
    people: people.data ?? [],
    plans: plans.data ?? [],
    personName: new Map((persons ?? []).map((row) => [row.id, row.name])),
  };
}

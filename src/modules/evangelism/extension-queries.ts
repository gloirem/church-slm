import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { MissionSummary, PrayerSummary } from "./model";

async function myPerson(access: MembersAccess) {
  if (!access.supabase || !access.organizationId || !access.userId) return null;
  const { data } = await access.supabase.from("persons").select("id, primary_branch_id").eq("organization_id", access.organizationId).eq("profile_id", access.userId).is("archived_at", null).maybeSingle();
  return data;
}

/** Missions the reader may see, and the one chosen with its team, reports, money and approvals. */
export async function loadMissions(access: MembersAccess, missionId: string | null, personQuery: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [missions, partners, me] = await Promise.all([
    supabase.from("mission_projects").select("id, title, scope, destination, branch_id, starts_on, ends_on, status, minors_involved").eq("organization_id", organizationId).order("starts_on", { ascending: false }).limit(200),
    supabase.from("mission_partners").select("id, name, kind, city, country, contact_name, phone, email, notes, active").eq("organization_id", organizationId).order("name"),
    myPerson(access),
  ]);
  const selected = missionId ? ((await supabase.from("mission_projects").select("*").eq("id", missionId).maybeSingle()).data ?? null) : null;
  if (!selected) return { missions: missions.data ?? [], partners: partners.data ?? [], me: me?.id ?? null, selected: null };
  const [participants, reports, approvals, summary, people] = await Promise.all([
    supabase.from("mission_participants").select("id, person_id, role, is_minor, guardian_consent, guardian_name, safeguarding_checked, emergency_contact, confirmed").eq("mission_id", selected.id).order("created_at"),
    supabase.from("mission_reports").select("id, kind, report_on, summary, people_reached, challenges, expenditure_usd, by_name").eq("mission_id", selected.id).order("report_on", { ascending: false }),
    supabase.from("evangelism_approvals").select("id, decision, note, actor_name, created_at").eq("object_id", selected.id).order("created_at"),
    supabase.rpc("mission_summary", { p_mission: selected.id }),
    personQuery.trim().length >= 2 ? supabase.rpc("evangelism_people", { p_organization_id: organizationId, p_query: personQuery.trim().slice(0, 60) }) : Promise.resolve({ data: [] as { id: string; name: string; has_login: boolean }[] }),
  ]);
  const ids = [...new Set([selected.leader_person_id, ...(participants.data ?? []).map((row) => row.person_id)].filter((id): id is string => Boolean(id)))];
  const { data: names } = ids.length ? await supabase.rpc("evangelism_person_names", { p_organization_id: organizationId, p_ids: ids }) : { data: [] as { id: string; name: string }[] };
  return {
    missions: missions.data ?? [],
    partners: partners.data ?? [],
    me: me?.id ?? null,
    selected: {
      mission: selected,
      participants: participants.data ?? [],
      reports: reports.data ?? [],
      approvals: approvals.data ?? [],
      summary: (summary.data ?? null) as unknown as MissionSummary | null,
      people: people.data ?? [],
      personName: new Map((names ?? []).map((row) => [row.id, row.name])),
    },
  };
}

/** Prayer campaigns of the church; for the chosen one, the reader's own commitments and the counts. */
export async function loadPrayer(access: MembersAccess, prayerId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [campaigns, me, linkedCampaigns, linkedMissions, ministries] = await Promise.all([
    supabase.from("prayer_campaigns").select("id, title, branch_id, campaign_id, mission_id, team_ministry_id, starts_on, ends_on, schedule, meeting_place, prayer_points, status").eq("organization_id", organizationId).order("starts_on", { ascending: false }).limit(100),
    myPerson(access),
    supabase.from("evangelism_campaigns").select("id, title, status").eq("organization_id", organizationId).in("status", ["approved", "submitted", "draft"]).order("starts_on", { ascending: false }).limit(100),
    supabase.from("mission_projects").select("id, title, status").eq("organization_id", organizationId).in("status", ["approved", "submitted", "draft"]).order("starts_on", { ascending: false }).limit(100),
    supabase.from("ministries").select("id, name").eq("organization_id", organizationId).eq("status", "active").order("name"),
  ]);
  const selected = prayerId ? (campaigns.data ?? []).find((row) => row.id === prayerId) ?? null : null;
  const [commitments, summary] = selected
    ? await Promise.all([
        supabase.from("prayer_commitments").select("id, person_id, slot_on, slot_label, prayed").eq("prayer_campaign_id", selected.id).order("slot_on").order("slot_label"),
        supabase.rpc("prayer_campaign_summary", { p_campaign: selected.id }),
      ])
    : [{ data: [] as { id: string; person_id: string; slot_on: string; slot_label: string; prayed: boolean }[] }, { data: null }];
  return {
    campaigns: campaigns.data ?? [],
    me: me ?? null,
    linkedCampaigns: linkedCampaigns.data ?? [],
    linkedMissions: linkedMissions.data ?? [],
    ministries: ministries.data ?? [],
    selected,
    commitments: commitments.data ?? [],
    summary: (summary.data ?? null) as unknown as PrayerSummary | null,
  };
}

/** The content library and the campaigns that collect answers online. */
export async function loadDigital(access: MembersAccess, year: number) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [resources, campaigns, dashboard] = await Promise.all([
    supabase.from("evangelism_resources").select("id, title, kind, language, url, description, campaign_id, active").eq("organization_id", organizationId).order("active", { ascending: false }).order("title"),
    supabase.from("evangelism_campaigns").select("id, title, category, status, online_form, public_code, starts_on, ends_on, branch_id").eq("organization_id", organizationId).in("status", ["approved", "completed"]).order("starts_on", { ascending: false }).limit(100),
    access.can("evangelism.view") ? supabase.rpc("evangelism_dashboard", { p_organization_id: organizationId, p_year: year }) : Promise.resolve({ data: null }),
  ]);
  const online = (dashboard.data ?? null) as { online?: number; by_source?: Record<string, number> } | null;
  return { resources: resources.data ?? [], campaigns: campaigns.data ?? [], online: online?.online ?? null, bySource: online?.by_source ?? {} };
}

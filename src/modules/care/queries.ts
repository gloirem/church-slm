import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";
import { parseCareTotals, parseCaseFile } from "./model";

type Client = NonNullable<MembersAccess["supabase"]>;

async function personNames(supabase: Client, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map<string, string>();
  const { data } = await supabase.from("persons").select("id, first_name, last_name, other_names").in("id", wanted);
  return new Map((data ?? []).map((person) => [person.id, displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })]));
}

/** Pastors and counsellors of the given branches, by branch. */
export async function loadCareTeams(access: MembersAccess, branchIds: string[]) {
  const teams = new Map<string, { id: string; name: string; cases: boolean; prayer: boolean; appointments: boolean }[]>();
  if (!access.supabase || !access.organizationId) return teams;
  const supabase = access.supabase;
  const organizationId = access.organizationId;
  await Promise.all(
    [...new Set(branchIds)].slice(0, 8).map(async (branchId) => {
      const { data } = await supabase.rpc("care_team", { p_organization_id: organizationId, p_branch_id: branchId });
      teams.set(branchId, (data ?? []).map((row) => ({ id: row.profile_id, name: row.display_name, cases: row.cases, prayer: row.prayer, appointments: row.appointments })));
    }),
  );
  return teams;
}

/** Everything the pastoral desk shows. Each list is already cut down by the database to what this reader may see. */
export async function loadCareDesk(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId, userId } = access;
  const [prayers, triage, cases, register, appointments, availability] = await Promise.all([
    supabase
      .from("prayer_requests")
      .select("id, branch_id, person_id, requester_name, title, description, category, confidentiality, preferred_follow_up, status, assigned_profile_id, follow_up_on, outcome_note, created_at")
      .eq("organization_id", organizationId)
      .not("status", "in", "(resolved,closed)")
      .order("created_at", { ascending: false })
      .limit(60),
    access.can("care.prayer.manage") ? supabase.rpc("prayer_triage", { p_organization_id: organizationId }) : Promise.resolve({ data: [] }),
    supabase.from("pastoral_cases").select("id, reference, branch_id, person_id, lead_profile_id, category, classification, status, next_follow_up_on, opened_at").eq("organization_id", organizationId).order("opened_at", { ascending: false }).limit(100),
    access.can("care.cases.reassign") ? supabase.rpc("case_register", { p_organization_id: organizationId }) : Promise.resolve({ data: [] }),
    supabase
      .from("counseling_appointments")
      .select("id, branch_id, person_id, counselor_profile_id, mode, topic, preferred_times, starts_at, ends_at, location, meeting_link, status, cancel_reason, created_at")
      .eq("organization_id", organizationId)
      .in("status", ["requested", "confirmed"])
      .order("starts_at", { ascending: true, nullsFirst: true })
      .limit(60),
    userId ? supabase.from("counselor_availability").select("id, branch_id, weekday, starts, ends, mode").eq("profile_id", userId).order("weekday").order("starts") : Promise.resolve({ data: [] }),
  ]);
  // A member who is also staff would see their own requests here; the desk is for the people one serves.
  const mine = new Set((await supabase.from("persons").select("id").eq("profile_id", userId ?? "")).data?.map((row) => row.id) ?? []);
  const prayerRows = (prayers.data ?? []).filter((row) => !row.person_id || !mine.has(row.person_id) || row.assigned_profile_id === userId);
  const appointmentRows = (appointments.data ?? []).filter((row) => !mine.has(row.person_id) || row.counselor_profile_id === userId);
  const names = await personNames(supabase, [...prayerRows.map((row) => row.person_id), ...(cases.data ?? []).map((row) => row.person_id), ...appointmentRows.map((row) => row.person_id)]);
  return {
    prayers: prayerRows.map((row) => ({ ...row, person: row.person_id ? (names.get(row.person_id) ?? "—") : (row.requester_name ?? "—") })),
    triage: triage.data ?? [],
    cases: (cases.data ?? []).map((row) => ({ ...row, person: names.get(row.person_id) ?? "—", isLead: row.lead_profile_id === userId })),
    register: register.data ?? [],
    appointments: appointmentRows.map((row) => ({ ...row, person: names.get(row.person_id) ?? "—" })),
    availability: availability.data ?? [],
  };
}

/** One case, through the logged door. `null` = not found or not allowed (the same answer, on purpose). */
export async function loadCaseFile(access: MembersAccess, caseId: string) {
  if (!access.supabase) return null;
  const { data, error } = await access.supabase.rpc("read_pastoral_case", { p_case_id: caseId });
  if (error) return null;
  return parseCaseFile(data);
}

/** The member's own requests and appointments. */
export async function loadMyCare(access: MembersAccess, personId: string, branchId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [prayers, appointments, availability, team] = await Promise.all([
    supabase.from("prayer_requests").select("id, title, category, confidentiality, status, created_at").eq("person_id", personId).order("created_at", { ascending: false }).limit(30),
    supabase.from("counseling_appointments").select("id, mode, topic, preferred_times, starts_at, ends_at, location, meeting_link, status, counselor_profile_id, created_at").eq("person_id", personId).order("created_at", { ascending: false }).limit(20),
    supabase.from("counselor_availability").select("id, profile_id, weekday, starts, ends, mode").eq("organization_id", organizationId).eq("branch_id", branchId).order("weekday").order("starts"),
    supabase.rpc("care_team", { p_organization_id: organizationId, p_branch_id: branchId }),
  ]);
  const names = new Map((team.data ?? []).map((row) => [row.profile_id, row.display_name]));
  return {
    prayers: prayers.data ?? [],
    appointments: (appointments.data ?? []).map((row) => ({ ...row, counselor: row.counselor_profile_id ? (names.get(row.counselor_profile_id) ?? null) : null })),
    availability: (availability.data ?? []).map((row) => ({ ...row, counselor: names.get(row.profile_id) ?? "—" })),
  };
}

// ---------------------------------------------------------------------------
// Increments B and C
// ---------------------------------------------------------------------------

/** Reminders, referrals, rules and totals of the pastoral desk. */
export async function loadCareFollowUp(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [reminders, referrals, rules, totals] = await Promise.all([
    supabase.from("care_reminders").select("id, branch_id, trigger, person_id, due_on, restricted, source_type").eq("organization_id", organizationId).eq("status", "open").order("due_on").limit(80),
    supabase.from("pastoral_referrals").select("id, branch_id, group_id, person_id, kind, message, status, taken_by, raised_by, created_at").eq("organization_id", organizationId).neq("status", "closed").order("created_at", { ascending: false }).limit(60),
    supabase.from("care_rules").select("trigger, enabled, days_after").eq("organization_id", organizationId),
    access.can("care.dashboard") ? supabase.rpc("care_dashboard", { p_organization_id: organizationId }) : Promise.resolve({ data: null }),
  ]);
  const referralRows = (referrals.data ?? []).filter((row) => row.raised_by !== access.userId);
  const names = await personNames(supabase, [...(reminders.data ?? []).map((row) => row.person_id), ...referralRows.map((row) => row.person_id)]);
  return {
    reminders: (reminders.data ?? []).map((row) => ({ ...row, person: names.get(row.person_id) ?? "—" })),
    referrals: referralRows.map((row) => ({ ...row, person: names.get(row.person_id) ?? "—" })),
    rules: new Map((rules.data ?? []).map((row) => [row.trigger, row])),
    totals: totals.data ? parseCareTotals(totals.data) : null,
  };
}

/** Pathways with their stages, and the enrolments this reader may see. */
export async function loadDiscipleship(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [pathways, stages, enrollments] = await Promise.all([
    supabase.from("discipleship_pathways").select("id, name, description").eq("organization_id", organizationId).is("archived_at", null).order("name"),
    supabase.from("pathway_stages").select("id, pathway_id, sort_order, title, objectives, activities").eq("organization_id", organizationId).order("sort_order"),
    supabase.from("pathway_enrollments").select("id, pathway_id, person_id, mentor_person_id, status, started_on, completed_at").eq("organization_id", organizationId).order("started_on", { ascending: false }).limit(300),
  ]);
  const ids = (enrollments.data ?? []).map((row) => row.id);
  const completions = ids.length ? await supabase.from("stage_completions").select("enrollment_id, stage_id").in("enrollment_id", ids) : { data: [] as { enrollment_id: string; stage_id: string }[] };
  const names = await personNames(supabase, (enrollments.data ?? []).flatMap((row) => [row.person_id, row.mentor_person_id]));
  const done = new Map<string, Set<string>>();
  for (const row of completions.data ?? []) done.set(row.enrollment_id, (done.get(row.enrollment_id) ?? new Set()).add(row.stage_id));
  return {
    pathways: (pathways.data ?? []).map((pathway) => ({ ...pathway, stages: (stages.data ?? []).filter((stage) => stage.pathway_id === pathway.id) })),
    enrollments: (enrollments.data ?? []).map((row) => ({ ...row, person: names.get(row.person_id) ?? "—", mentor: row.mentor_person_id ? (names.get(row.mentor_person_id) ?? "—") : null, done: done.get(row.id) ?? new Set<string>() })),
  };
}

/** Groups this reader manages, with their people and latest meetings. */
export async function loadGroups(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: groups } = await supabase.from("small_groups").select("id, branch_id, name, leader_person_id, meeting_day, place").eq("organization_id", organizationId).is("archived_at", null).order("name");
  const ids = (groups ?? []).map((group) => group.id);
  if (ids.length === 0) return [];
  const [members, meetings] = await Promise.all([
    supabase.from("small_group_members").select("id, group_id, person_id").in("group_id", ids).is("left_on", null),
    supabase.from("small_group_meetings").select("id, group_id, held_on, topic").in("group_id", ids).order("held_on", { ascending: false }).limit(200),
  ]);
  const meetingIds = (meetings.data ?? []).map((row) => row.id);
  const attendance = meetingIds.length ? await supabase.from("small_group_attendance").select("meeting_id").in("meeting_id", meetingIds) : { data: [] as { meeting_id: string }[] };
  const present = new Map<string, number>();
  for (const row of attendance.data ?? []) present.set(row.meeting_id, (present.get(row.meeting_id) ?? 0) + 1);
  const names = await personNames(supabase, [...(groups ?? []).map((group) => group.leader_person_id), ...(members.data ?? []).map((row) => row.person_id)]);
  return (groups ?? []).map((group) => ({
    ...group,
    leader: group.leader_person_id ? (names.get(group.leader_person_id) ?? "—") : null,
    members: (members.data ?? []).filter((row) => row.group_id === group.id).map((row) => ({ id: row.id, personId: row.person_id, name: names.get(row.person_id) ?? "—" })),
    meetings: (meetings.data ?? []).filter((row) => row.group_id === group.id).slice(0, 4).map((row) => ({ ...row, present: present.get(row.id) ?? 0 })),
  }));
}

/** The member's own growth: their pathways, the people they mentor, the groups they lead or belong to. */
export async function loadMyGrowth(access: MembersAccess, personId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [enrollments, mentees, groups, referrals] = await Promise.all([
    supabase.from("pathway_enrollments").select("id, pathway_id, person_id, mentor_person_id, status").eq("organization_id", organizationId).limit(200),
    supabase.rpc("my_mentees", { p_organization_id: organizationId }),
    supabase.from("small_groups").select("id, name, leader_person_id, meeting_day, place").eq("organization_id", organizationId).is("archived_at", null).order("name"),
    supabase.from("pastoral_referrals").select("id, group_id, person_id, kind, status, created_at").eq("raised_by", access.userId ?? "").order("created_at", { ascending: false }).limit(20),
  ]);
  const relevant = (enrollments.data ?? []).filter((row) => row.person_id === personId || row.mentor_person_id === personId);
  const pathwayIds = [...new Set(relevant.map((row) => row.pathway_id))];
  const [pathways, stages, completions] = await Promise.all([
    pathwayIds.length ? supabase.from("discipleship_pathways").select("id, name").in("id", pathwayIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    pathwayIds.length ? supabase.from("pathway_stages").select("id, pathway_id, title, objectives, activities, sort_order").in("pathway_id", pathwayIds).order("sort_order") : Promise.resolve({ data: [] as { id: string; pathway_id: string; title: string; objectives: string | null; activities: string | null; sort_order: number }[] }),
    relevant.length ? supabase.from("stage_completions").select("enrollment_id, stage_id").in("enrollment_id", relevant.map((row) => row.id)) : Promise.resolve({ data: [] as { enrollment_id: string; stage_id: string }[] }),
  ]);
  const pathwayName = new Map((pathways.data ?? []).map((row) => [row.id, row.name]));
  const done = (enrollmentId: string) => new Set((completions.data ?? []).filter((row) => row.enrollment_id === enrollmentId).map((row) => row.stage_id));
  const journey = (row: { id: string; pathway_id: string; status: string }) => ({
    enrollmentId: row.id,
    pathway: pathwayName.get(row.pathway_id) ?? "—",
    status: row.status,
    stages: (stages.data ?? []).filter((stage) => stage.pathway_id === row.pathway_id).map((stage) => ({ ...stage, done: done(row.id).has(stage.id) })),
  });
  const led = (groups.data ?? []).filter((group) => group.leader_person_id === personId);
  const ledDetail = await Promise.all(
    led.map(async (group) => {
      const [roster, meetings] = await Promise.all([
        supabase.rpc("group_roster", { p_group_id: group.id }),
        supabase.from("small_group_meetings").select("id, held_on, topic, notes").eq("group_id", group.id).order("held_on", { ascending: false }).limit(3),
      ]);
      const meetingIds = (meetings.data ?? []).map((row) => row.id);
      const attendance = meetingIds.length ? await supabase.from("small_group_attendance").select("meeting_id, person_id").in("meeting_id", meetingIds) : { data: [] as { meeting_id: string; person_id: string }[] };
      return {
        ...group,
        roster: (roster.data ?? []).map((row) => ({ id: row.person_id, name: displayName({ firstName: row.first_name, lastName: row.last_name }), phone: row.phone })),
        meetings: (meetings.data ?? []).map((row) => ({ ...row, present: (attendance.data ?? []).filter((entry) => entry.meeting_id === row.id).map((entry) => entry.person_id) })),
      };
    }),
  );
  return {
    mine: relevant.filter((row) => row.person_id === personId).map(journey),
    mentees: (mentees.data ?? []).map((row) => ({ name: displayName({ firstName: row.first_name, lastName: row.last_name }), ...journey({ id: row.enrollment_id, pathway_id: row.pathway_id, status: row.status }) })),
    led: ledDetail,
    joined: (groups.data ?? []).filter((group) => group.leader_person_id !== personId),
    referrals: referrals.data ?? [],
  };
}

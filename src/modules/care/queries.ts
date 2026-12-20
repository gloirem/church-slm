import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";
import { parseCaseFile } from "./model";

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

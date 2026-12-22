import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { displayName } from "@/modules/members/model";

type Person = { id: string; first_name: string; last_name: string; other_names: string | null };
const nameOf = (person: Person) => displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names });

/** People the reader may see, for the pickers of this division (row-level security has already filtered them). */
export async function loadPeople(access: MembersAccess, branchId?: string) {
  if (!access.supabase || !access.organizationId) return [];
  let query = access.supabase
    .from("persons")
    .select("id, first_name, last_name, other_names, date_of_birth")
    .eq("organization_id", access.organizationId)
    .is("archived_at", null)
    .order("last_name")
    .order("first_name")
    .limit(1000);
  if (branchId) query = query.eq("primary_branch_id", branchId);
  const { data } = await query;
  return (data ?? []).map((person) => ({ id: person.id, name: nameOf(person), born: person.date_of_birth }));
}

/** Programme, team and templates of one service. */
export async function loadPlanning(access: MembersAccess, sessionId: string) {
  if (!access.supabase || !access.organizationId) return { items: [], team: [], templates: [] };
  const [{ data: items }, { data: team }, { data: templates }] = await Promise.all([
    access.supabase.from("service_items").select("id, item_type, title, duration_minutes, person_id").eq("session_id", sessionId).order("sort_order").order("created_at"),
    access.supabase.from("service_assignments").select("id, role, person_id, status, response_note").eq("session_id", sessionId).order("role"),
    access.supabase.from("service_templates").select("id, name").eq("organization_id", access.organizationId).is("archived_at", null).order("name"),
  ]);
  return { items: items ?? [], team: team ?? [], templates: templates ?? [] };
}

export async function loadChildrenDesk(access: MembersAccess, sessionId: string) {
  if (!access.supabase) return [];
  const { data } = await access.supabase.rpc("children_desk", { p_session_id: sessionId });
  return (data ?? []).map((row) => ({
    checkinId: row.checkin_id,
    childId: row.child_person_id,
    name: displayName({ firstName: row.first_name, lastName: row.last_name }),
    released: row.status === "released",
    releasedTo: row.released_to_name,
    override: row.release_method === "override",
    droppedBy: row.dropped_by_name,
    contacts: (Array.isArray(row.contacts) ? row.contacts : []).flatMap((contact) =>
      contact && typeof contact === "object" && !Array.isArray(contact) && typeof contact.relationship_id === "string"
        ? [{ id: contact.relationship_id, name: typeof contact.name === "string" ? contact.name : "—" }]
        : [],
    ),
  }));
}

export async function loadCareNotes(access: MembersAccess, childIds: string[]) {
  if (!access.supabase || childIds.length === 0) return new Map<string, { allergies: string | null; care_notes: string | null }>();
  const { data } = await access.supabase.from("child_care_notes").select("person_id, allergies, care_notes").in("person_id", childIds);
  return new Map((data ?? []).map((row) => [row.person_id, { allergies: row.allergies, care_notes: row.care_notes }]));
}

export async function loadVolunteers(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("volunteer_profiles")
    .select("id, person_id, skills, availability, max_per_month")
    .eq("organization_id", access.organizationId)
    .is("archived_at", null)
    .limit(300);
  const ids = (data ?? []).map((row) => row.person_id);
  const [{ data: persons }, { data: served }] = await Promise.all([
    ids.length ? access.supabase.from("persons").select("id, first_name, last_name, other_names").in("id", ids) : Promise.resolve({ data: [] as Person[] }),
    ids.length ? access.supabase.from("service_assignments").select("person_id, status").in("person_id", ids).neq("status", "declined").limit(2000) : Promise.resolve({ data: [] as { person_id: string; status: string }[] }),
  ]);
  const names = new Map((persons ?? []).map((person) => [person.id, nameOf(person)]));
  const count = new Map<string, number>();
  for (const row of served ?? []) count.set(row.person_id, (count.get(row.person_id) ?? 0) + 1);
  return (data ?? [])
    .map((row) => ({ ...row, name: names.get(row.person_id) ?? "—", served: count.get(row.person_id) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export async function loadFacilities(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return { resources: [], bookings: [], maintenance: [] };
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [{ data: resources }, { data: bookings }, { data: maintenance }] = await Promise.all([
    access.supabase.from("resources").select("id, branch_id, kind, name, condition, owner_note, responsible_person_id").eq("organization_id", access.organizationId).is("archived_at", null).order("name"),
    access.supabase.from("resource_bookings").select("id, resource_id, branch_id, starts_at, ends_at, purpose, status, requested_by, decision_note").eq("organization_id", access.organizationId).gte("ends_at", since).in("status", ["requested", "approved"]).order("starts_at").limit(100),
    access.supabase.from("maintenance_records").select("id, resource_id, description, due_on, done_on, condition_after").eq("organization_id", access.organizationId).order("created_at", { ascending: false }).limit(30),
  ]);
  return { resources: resources ?? [], bookings: bookings ?? [], maintenance: maintenance ?? [] };
}

export async function loadTasks(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("operational_tasks")
    .select("id, branch_id, category, title, details, assigned_person_id, due_on, status, completed_at")
    .eq("organization_id", access.organizationId)
    .neq("status", "cancelled")
    .order("status", { ascending: false })
    .order("due_on", { ascending: true, nullsFirst: false })
    .limit(100);
  return data ?? [];
}

/** Figures of the operations dashboard, each counted under the reader's own rights. */
export async function loadOperationsDashboard(access: MembersAccess, today: string) {
  if (!access.supabase || !access.organizationId) return null;
  const org = access.organizationId;
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString();
  const head = { count: "exact", head: true } as const;
  const [recent, upcoming, tasksOpen, tasksLate, pending, broken, children, resources, bookings] = await Promise.all([
    access.supabase.rpc("search_attendance_sessions", { p_organization_id: org, p_limit: 8 }),
    access.supabase.from("attendance_sessions").select("id, title, held_on, starts_at, venue, expected_attendance").eq("organization_id", org).gte("held_on", today).lte("held_on", soon).order("held_on").order("starts_at").limit(20),
    access.supabase.from("operational_tasks").select("id", head).eq("organization_id", org).eq("status", "open"),
    access.supabase.from("operational_tasks").select("id", head).eq("organization_id", org).eq("status", "open").lt("due_on", today),
    access.supabase.from("resource_bookings").select("id", head).eq("organization_id", org).eq("status", "requested"),
    access.supabase.from("resources").select("id", head).eq("organization_id", org).eq("condition", "out_of_service").is("archived_at", null),
    access.supabase.from("child_checkins").select("id", head).eq("organization_id", org).gte("checked_in_at", monthAgo),
    access.supabase.from("resources").select("id", head).eq("organization_id", org).is("archived_at", null),
    access.supabase.from("resource_bookings").select("id", head).eq("organization_id", org).eq("status", "approved").gte("starts_at", monthAgo),
  ]);
  const ids = (upcoming.data ?? []).map((row) => row.id);
  const { data: team } = ids.length ? await access.supabase.from("service_assignments").select("session_id, status").in("session_id", ids) : { data: [] as { session_id: string; status: string }[] };
  const coverage = (id: string) => {
    const rows = (team ?? []).filter((row) => row.session_id === id && row.status !== "declined");
    return { assigned: rows.length, confirmed: rows.filter((row) => row.status === "confirmed").length, open: rows.filter((row) => row.status === "substitute_requested").length };
  };
  return {
    recent: recent.data ?? [],
    upcoming: (upcoming.data ?? []).map((row) => ({ ...row, ...coverage(row.id) })),
    tasksOpen: tasksOpen.count ?? 0,
    tasksLate: tasksLate.count ?? 0,
    bookingsPending: pending.count ?? 0,
    outOfService: broken.count ?? 0,
    childrenMonth: children.count ?? 0,
    resources: resources.count ?? 0,
    bookingsMonth: bookings.count ?? 0,
  };
}

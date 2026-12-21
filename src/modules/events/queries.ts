import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { EventsDashboard, EventsTab, PlanSummary, PlanTab } from "./model";

const PLAN_COLUMNS =
  "id, event_id, branch_id, ministry_id, kind, organiser_name, expected_attendance, status, submitted_at, decided_by_name, decided_at, return_reason, registration_mode, registration_opens_at, registration_closes_at, capacity, waitlist, max_guests, fee_amount, fee_currency, session_id, fin_project_id, summary, closed_at, created_by, created_at";
const EVENT_COLUMNS = "id, title, slug, venue, starts_at, ends_at, is_public, status, branch_id, capacity, registration_open";

type Supabase = NonNullable<MembersAccess["supabase"]>;
const clean = (query: string) => query.replace(/[%,()]/g, "").trim();

/** Ministries the signed-in person leads (or assists): they may plan events for them. */
async function ledMinistries(supabase: Supabase, organizationId: string, userId: string | null) {
  if (!userId) return [];
  const { data: me } = await supabase.from("persons").select("id").eq("organization_id", organizationId).eq("profile_id", userId).is("archived_at", null).maybeSingle();
  if (!me) return [];
  const { data: rows } = await supabase.from("ministry_members").select("ministry_id, role").eq("person_id", me.id).is("left_on", null).in("role", ["leader", "assistant"]);
  const ids = [...new Set((rows ?? []).map((row) => row.ministry_id))];
  if (!ids.length) return [];
  const { data: ministries } = await supabase.from("ministries").select("id, name").in("id", ids).order("name");
  return ministries ?? [];
}

async function eventsFor(supabase: Supabase, ids: string[]) {
  if (!ids.length) return new Map<string, EventRow>();
  const { data } = await supabase.from("events").select(EVENT_COLUMNS).in("id", ids);
  return new Map((data ?? []).map((row) => [row.id, row as EventRow]));
}
export interface EventRow {
  id: string;
  title: unknown;
  slug: string;
  venue: string | null;
  starts_at: string;
  ends_at: string | null;
  is_public: boolean;
  status: string;
  branch_id: string | null;
  capacity: number | null;
  registration_open: boolean;
}

/** The events list and its tabs. */
export async function loadEvents(access: MembersAccess, tab: EventsTab) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const want = (...tabs: EventsTab[]) => tabs.includes(tab);
  const [dashboard, plans, settings, accounts, ministries, unplanned] = await Promise.all([
    want("overview") ? supabase.rpc("ev_dashboard", { p_organization_id: organizationId }) : Promise.resolve({ data: null }),
    supabase.from("ev_plans").select(PLAN_COLUMNS).eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(300),
    want("settings") ? supabase.from("ev_settings").select("finance_account_id, public_registration").eq("organization_id", organizationId).maybeSingle() : Promise.resolve({ data: null }),
    want("settings") ? supabase.from("fin_accounts").select("id, name, kind").eq("organization_id", organizationId).is("archived_at", null).order("name") : Promise.resolve({ data: [] as { id: string; name: string; kind: string }[] }),
    want("events") ? ledMinistries(supabase, organizationId, access.userId) : Promise.resolve([] as { id: string; name: string }[]),
    want("events") ? supabase.from("events").select("id, title, starts_at, branch_id").eq("organization_id", organizationId).is("archived_at", null).gte("starts_at", new Date().toISOString()).order("starts_at").limit(100) : Promise.resolve({ data: [] as { id: string; title: unknown; starts_at: string; branch_id: string | null }[] }),
  ]);
  const planRows = plans.data ?? [];
  const events = await eventsFor(supabase, planRows.map((row) => row.event_id));
  const planned = new Set(planRows.map((row) => row.event_id));
  const rows = planRows
    .map((plan) => ({ plan, event: events.get(plan.event_id) ?? null }))
    .sort((a, b) => (a.event?.starts_at ?? "").localeCompare(b.event?.starts_at ?? ""));
  return {
    dashboard: (dashboard.data ?? null) as EventsDashboard | null,
    rows,
    settings: settings.data ?? null,
    accounts: accounts.data ?? [],
    ministries,
    unplanned: (unplanned.data ?? []).filter((row) => !planned.has(row.id)),
  };
}

/** One event's workspace, one tab at a time. */
export async function loadPlan(access: MembersAccess, planId: string, tab: PlanTab, options: { query: string; personQuery: string }) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: plan } = await supabase.from("ev_plans").select(PLAN_COLUMNS).eq("id", planId).maybeSingle();
  if (!plan) return null;
  const want = (...tabs: PlanTab[]) => tabs.includes(tab);
  const empty = Promise.resolve({ data: [] as never[] });
  const people = clean(options.personQuery);
  const search = clean(options.query);
  const [event, summary, programme, team, budget, registrations, feedback, bookings, tasks, resources, persons, ministry, led] = await Promise.all([
    supabase.from("events").select(EVENT_COLUMNS).eq("id", plan.event_id).maybeSingle(),
    supabase.rpc("ev_plan_summary", { p_plan: plan.id }),
    want("programme", "plan") ? supabase.from("ev_programme").select("id, starts_at, title, speaker, note, sort_order").eq("plan_id", plan.id).order("sort_order") : empty,
    want("team") ? supabase.from("ev_team").select("id, person_id, role, status, answered_at").eq("plan_id", plan.id).order("created_at") : empty,
    want("budget", "plan") ? supabase.from("ev_budget_lines").select("id, direction, label, amount, currency").eq("plan_id", plan.id).order("created_at") : empty,
    want("registrations", "door")
      ? (() => {
          let q = supabase.from("ev_registrations").select("id, person_id, first_name, last_name, phone, email, guests, source, status, ticket_code, checked_in_at, checked_in_by_name, created_at")
            .eq("plan_id", plan.id).order("created_at");
          if (search.length >= 2) q = q.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%,phone.ilike.%${search}%,ticket_code.ilike.%${search.toUpperCase()}%`);
          return q.limit(500);
        })()
      : empty,
    want("results") ? supabase.from("ev_feedback").select("id, rating, comment, created_at").eq("plan_id", plan.id).order("created_at", { ascending: false }).limit(200) : empty,
    want("logistics") ? supabase.from("resource_bookings").select("id, resource_id, starts_at, ends_at, status, decision_note").eq("event_id", plan.event_id).order("starts_at") : empty,
    want("logistics") ? supabase.from("operational_tasks").select("id, category, title, assigned_person_id, due_on, status").eq("event_id", plan.event_id).order("due_on") : empty,
    want("logistics") ? supabase.from("resources").select("id, name, kind, branch_id").eq("organization_id", organizationId).is("archived_at", null).order("name") : empty,
    (want("team") || want("registrations") || want("logistics")) && people.length >= 2
      ? supabase.from("persons").select("id, first_name, last_name, primary_branch_id").eq("organization_id", organizationId).is("archived_at", null)
          .or(`first_name.ilike.%${people}%,last_name.ilike.%${people}%`).order("last_name").limit(30)
      : empty,
    plan.ministry_id ? supabase.from("ministries").select("name").eq("id", plan.ministry_id).maybeSingle() : Promise.resolve({ data: null }),
    ledMinistries(supabase, organizationId, access.userId),
  ]);
  const registrationIds = (registrations.data ?? []).map((row) => row.id);
  const payments = want("registrations") && registrationIds.length
    ? await supabase.from("ev_payments").select("id, registration_id, receipt_number, amount, currency, received_on, method, reference, fin_status").in("registration_id", registrationIds).order("created_at")
    : { data: [] as never[] };
  const teamIds = [...new Set([...(team.data ?? []).map((row) => row.person_id), ...(tasks.data ?? []).map((row) => row.assigned_person_id).filter((id): id is string => !!id)])];
  const names = teamIds.length ? (await supabase.from("persons").select("id, first_name, last_name").in("id", teamIds)).data ?? [] : [];
  const nameOf = new Map(names.map((row) => [row.id, `${row.first_name} ${row.last_name}`]));
  const manage = access.branchesFor("events.manage").some((branch) => branch.id === plan.branch_id) || (!!plan.ministry_id && led.some((row) => row.id === plan.ministry_id));
  return {
    plan,
    event: (event.data ?? null) as EventRow | null,
    summary: (summary.data ?? null) as PlanSummary | null,
    programme: programme.data ?? [],
    team: (team.data ?? []).map((row) => ({ ...row, name: nameOf.get(row.person_id) ?? "—" })),
    budget: budget.data ?? [],
    registrations: registrations.data ?? [],
    payments: payments.data ?? [],
    feedback: feedback.data ?? [],
    bookings: bookings.data ?? [],
    tasks: (tasks.data ?? []).map((row) => ({ ...row, person: row.assigned_person_id ? (nameOf.get(row.assigned_person_id) ?? "—") : null })),
    resources: resources.data ?? [],
    persons: persons.data ?? [],
    ministryName: ministry.data?.name ?? null,
    can: {
      manage,
      approve: access.branchesFor("events.approve").some((branch) => branch.id === plan.branch_id) && plan.created_by !== access.userId,
      checkIn: manage || access.branchesFor("events.checkin").some((branch) => branch.id === plan.branch_id),
    },
  };
}

export interface MemberEvent {
  plan_id: string;
  title: unknown;
  starts_at: string;
  ends_at: string | null;
  venue: string | null;
  kind: string;
  fee: number;
  currency: string;
  max_guests: number;
  plan_status: string;
  open: boolean;
  full: boolean;
  waitlist: boolean;
  mine: { id: string; status: string; ticket: string; guests: number; checked_in: boolean } | null;
}

/** A member's own area: events open to them, their tickets and their team places. */
export async function loadMemberEvents(access: MembersAccess) {
  if (!access.supabase || !access.organizationId || !access.userId) return null;
  const { supabase, organizationId } = access;
  const { data: me } = await supabase.from("persons").select("id").eq("organization_id", organizationId).eq("profile_id", access.userId).is("archived_at", null).maybeSingle();
  const [events, team] = await Promise.all([
    supabase.rpc("ev_member_events", { p_organization_id: organizationId }),
    me ? supabase.from("ev_team").select("id, plan_id, role, status").eq("person_id", me.id).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] as never[] }),
  ]);
  const teamRows = team.data ?? [];
  const plans = teamRows.length ? (await supabase.from("ev_plans").select("id, event_id, status").in("id", teamRows.map((row) => row.plan_id))).data ?? [] : [];
  const eventRows = await eventsFor(supabase, plans.map((row) => row.event_id));
  const planOf = new Map(plans.map((row) => [row.id, row]));
  return {
    isMember: !!me,
    events: ((events.data ?? []) as unknown as MemberEvent[]),
    team: teamRows
      .map((row) => ({ ...row, plan: planOf.get(row.plan_id) ?? null, event: eventRows.get(planOf.get(row.plan_id)?.event_id ?? "") ?? null }))
      .filter((row) => row.event && row.plan && !["cancelled", "closed"].includes(row.plan.status)),
  };
}

/** Count for the member home panel. */
export async function memberEventCount(access: MembersAccess): Promise<{ open: number; mine: number }> {
  if (!access.supabase || !access.organizationId || !access.userId) return { open: 0, mine: 0 };
  const { data } = await access.supabase.rpc("ev_member_events", { p_organization_id: access.organizationId });
  const rows = (data ?? []) as unknown as MemberEvent[];
  return { open: rows.filter((row) => row.open && !row.mine).length, mine: rows.filter((row) => row.mine).length };
}

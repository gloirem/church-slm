import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { DepartmentHome } from "./home";
import type { MinistryDashboard, MinistryOverviewRow, WorkspaceTab } from "./model";

/** The registry, the ministries the reader serves in, and (for overseers) the headquarters view. */
export async function loadMinistries(access: MembersAccess, year: number) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [registry, mine, overview, leaders] = await Promise.all([
    supabase.from("ministries").select("id, code, name, kind, branch_id, purpose, meeting_time, status").eq("organization_id", organizationId).order("name"),
    supabase.rpc("ministries_mine", { p_organization_id: organizationId }),
    access.can("ministries.view") ? supabase.rpc("ministries_overview", { p_organization_id: organizationId, p_year: year }) : Promise.resolve({ data: [] }),
    supabase.from("ministry_members").select("ministry_id, persons!inner(first_name, last_name)").eq("organization_id", organizationId).eq("role", "assistant").is("left_on", null),
  ]);
  const assistants = new Map<string, string>();
  for (const row of leaders.data ?? []) {
    const person = Array.isArray(row.persons) ? row.persons[0] : row.persons;
    if (person) assistants.set(row.ministry_id, [assistants.get(row.ministry_id), `${person.first_name} ${person.last_name}`].filter(Boolean).join(", "));
  }
  return {
    assistants,
    registry: registry.data ?? [],
    mine: mine.data ?? [],
    overview: ((overview.data ?? []) as unknown as MinistryOverviewRow[]) ?? [],
  };
}

/** One ministry's workspace: what every tab needs is read only when that tab is open. */
export async function loadWorkspace(access: MembersAccess, ministryId: string, year: number, tab: WorkspaceTab, today: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [{ data: ministry }, { data: dashboard }, { data: roster }, { data: home }] = await Promise.all([
    supabase.from("ministries").select("id, name, kind, branch_id, purpose, meeting_time, status").eq("id", ministryId).maybeSingle(),
    supabase.rpc("ministry_dashboard", { p_ministry: ministryId, p_year: year }),
    supabase.rpc("ministry_roster", { p_ministry: ministryId, p_history: tab === "members" }),
    tab === "overview" ? supabase.rpc("ministry_home", { p_ministry: ministryId }) : Promise.resolve({ data: null }),
  ]);
  if (!ministry || !dashboard) return null;
  const board = dashboard as unknown as MinistryDashboard;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const wants = (...tabs: WorkspaceTab[]) => tabs.includes(tab);
  const [activities, tasks, announcements, objectives, reports, budget, yearPlan, otherMinistries] = await Promise.all([
    wants("overview", "activities")
      ? supabase.from("ministry_activities").select("id, kind, title, description, starts_on, starts_at, ends_on, location, status, participants, outcome").eq("ministry_id", ministryId).gte("starts_on", yearStart).lte("starts_on", yearEnd).order("starts_on").order("starts_at")
      : Promise.resolve({ data: [] }),
    wants("overview", "tasks")
      ? supabase.from("ministry_tasks").select("id, title, description, assignee_person_id, due_on, priority, depends_on, progress, status, approved_at, created_at").eq("ministry_id", ministryId).order("status").order("due_on", { nullsFirst: false }).limit(200)
      : Promise.resolve({ data: [] }),
    wants("overview") ? supabase.from("ministry_announcements").select("id, title, body, pinned, author_name, created_at").eq("ministry_id", ministryId).order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    wants("overview", "plan") ? supabase.from("ministry_objectives").select("id, year, period, title, expected_outcome, owner_person_id, progress, status").eq("ministry_id", ministryId).eq("year", year).order("period").order("title") : Promise.resolve({ data: [] }),
    wants("reports") ? supabase.from("ministry_reports").select("id, period_kind, period_start, activities, participation, achievements, challenges, expenditure_usd, recommendations, status, submitted_at, acknowledged_at, feedback").eq("ministry_id", ministryId).order("period_start", { ascending: false }).limit(60) : Promise.resolve({ data: [] }),
    wants("budget") ? supabase.from("ministry_budgets").select("id, year, status, note, submitted_at, decided_by_name, decided_at, decision_note").eq("ministry_id", ministryId).eq("year", year).maybeSingle() : Promise.resolve({ data: null }),
    wants("plan") ? supabase.from("ministry_year_plans").select("year, theme, objectives, status").eq("organization_id", organizationId).eq("year", year).maybeSingle() : Promise.resolve({ data: null }),
    wants("members") && board.can_appoint ? supabase.from("ministries").select("id, name").eq("organization_id", organizationId).eq("status", "active").neq("id", ministryId).order("name") : Promise.resolve({ data: [] }),
  ]);

  const activityIds = (activities.data ?? []).filter((row) => row.kind === "meeting" || row.status === "done").map((row) => row.id);
  const taskIds = (tasks.data ?? []).map((row) => row.id);
  const [items, attendance, comments, lines] = await Promise.all([
    wants("activities") && activityIds.length ? supabase.from("ministry_meeting_items").select("id, activity_id, kind, body, owner_person_id, due_on, done").in("activity_id", activityIds).order("sort_order").order("created_at") : Promise.resolve({ data: [] }),
    wants("activities") && activityIds.length ? supabase.from("ministry_attendance").select("activity_id, person_id, present").in("activity_id", activityIds) : Promise.resolve({ data: [] }),
    wants("tasks") && taskIds.length ? supabase.from("ministry_task_comments").select("id, task_id, author_name, body, link, created_at").in("task_id", taskIds).order("created_at") : Promise.resolve({ data: [] }),
    wants("budget") && budget.data ? supabase.from("ministry_budget_lines").select("id, label, rubric, amount_usd").eq("budget_id", budget.data.id).order("created_at") : Promise.resolve({ data: [] }),
  ]);

  const people = roster ?? [];
  const names = new Map(people.map((row) => [row.person_id, row.name]));
  return {
    home: home as unknown as DepartmentHome | null,
    ministry,
    board,
    roster: people,
    names,
    today,
    activities: activities.data ?? [],
    tasks: tasks.data ?? [],
    announcements: announcements.data ?? [],
    objectives: objectives.data ?? [],
    reports: reports.data ?? [],
    budget: budget.data,
    lines: lines.data ?? [],
    yearPlan: yearPlan.data,
    otherMinistries: otherMinistries.data ?? [],
    items: items.data ?? [],
    attendance: attendance.data ?? [],
    comments: comments.data ?? [],
  };
}

/** People of the church a leader may enrol, found by name or member number. */
export async function findPeople(access: MembersAccess, ministryId: string, query: string) {
  if (!access.supabase || query.trim().length < 2) return [];
  const { data } = await access.supabase.rpc("ministry_find_people", { p_ministry: ministryId, p_query: query.trim().slice(0, 60) });
  return (data ?? []).map((row) => ({ id: row.id, name: [row.first_name, row.other_names, row.last_name].filter(Boolean).join(" "), number: row.member_number }));
}

/** Ministry budgets waiting for finance, and the year's decided ones. */
export async function loadMinistryBudgets(access: MembersAccess, year: number) {
  if (!access.supabase || !access.organizationId || !access.can("finance.manage")) return [];
  const { supabase, organizationId } = access;
  const { data: budgets } = await supabase.from("ministry_budgets").select("id, ministry_id, year, status, note, submitted_at, decided_by_name, decided_at, decision_note").eq("organization_id", organizationId).eq("year", year).neq("status", "draft");
  if (!budgets?.length) return [];
  const [{ data: ministries }, { data: lines }] = await Promise.all([
    supabase.from("ministries").select("id, name").in("id", budgets.map((row) => row.ministry_id)),
    supabase.from("ministry_budget_lines").select("budget_id, label, rubric, amount_usd").in("budget_id", budgets.map((row) => row.id)),
  ]);
  const name = new Map((ministries ?? []).map((row) => [row.id, row.name]));
  return budgets
    .map((row) => {
      const own = (lines ?? []).filter((line) => line.budget_id === row.id);
      return { ...row, ministry: name.get(row.ministry_id) ?? "—", lines: own, total: own.reduce((sum, line) => sum + Number(line.amount_usd), 0) };
    })
    .sort((a, b) => (a.status === "submitted" ? 0 : 1) - (b.status === "submitted" ? 0 : 1) || a.ministry.localeCompare(b.ministry));
}

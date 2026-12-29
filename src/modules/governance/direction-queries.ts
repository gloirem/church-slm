import "server-only";
import { loadActivities, loadActivityParts, seesCalendar } from "@/modules/activities/queries";
import { planFor, reportFor } from "@/modules/finance/book";
import { loadBook, loadFinanceDashboard, loadJournalSpan, loadPlanSource, loadProjects, loadSocialTotals } from "@/modules/finance/queries";
import type { MembersAccess } from "@/modules/members/access";
import { loadPeople } from "@/modules/members/people-queries";
import type { DirectionFigures } from "./direction";

export const seesDirection = (access: MembersAccess) => access.can("finance.view");

/** Everything the dashboard of a year is made of, as this person may read it. */
export async function loadDirection(access: MembersAccess, year: number, today: string) {
  if (!access.supabase || !access.organizationId) return null;
  const db = access.supabase;
  const org = access.organizationId;
  const from = `${year}-01-01`;
  const last = `${year}-12-31` < today ? `${year}-12-31` : today;
  const [figures, book, plan, dashboard, totals, projects, requests, pending, cases, activities, people, activity, notes, budgets, span] = await Promise.all([
    db.rpc("direction_figures", { p_organization_id: org, p_year: year }),
    // A year to come still tells what is held today.
    loadBook(access, last < from ? today : from, last),
    loadPlanSource(access, [year, year + 1], today),
    loadFinanceDashboard(access, `${today.slice(0, 4)}-01-01`, today),
    loadSocialTotals(access, year),
    loadProjects(access),
    db.from("fin_requests").select("id, reference, subject, amount, currency, created_at, due_on, status, circuit, step, account_id").eq("organization_id", org).in("status", ["in_progress", "authorized"]).order("created_at").limit(500),
    db.from("fin_entries").select("id, category, amount, currency", { count: "exact" }).eq("organization_id", org).eq("status", "pending").order("entry_date").limit(3),
    db.from("social_cases").select("id, number, type, status, opened_on").eq("organization_id", org).in("status", ["registered", "assessed", "in_decision", "deferred", "granted", "paid"]).order("opened_on").limit(200),
    seesCalendar(access) ? loadActivities(access) : null,
    access.can("persons.view") ? loadPeople(access) : null,
    db.rpc("direction_activity", { p_organization_id: org }),
    db.from("direction_notes").select("id, addressed_to, body, author, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(100),
    db.from("fin_budget_lines").select("year").eq("organization_id", org).limit(1000),
    loadJournalSpan(access),
  ]);
  if (figures.error) console.error("[direction]", figures.error.code, figures.error.message);
  const live = (activities ?? []).filter((row) => row.status !== "cancelled");
  const parts = await loadActivityParts(access, live.map((row) => row.id));
  const wholeBook = last < from ? { ...book, cells: [] } : book;
  const edge = (day: string | null) => (day ? Number(day.slice(0, 4)) : null);
  const first = edge(span.first);
  const end = edge(span.last);
  const lived = first !== null && end !== null ? Array.from({ length: end - first + 1 }, (_, index) => first + index) : [];
  return {
    figures: (figures.data ?? null) as unknown as DirectionFigures | null,
    book: wholeBook,
    report: reportFor(wholeBook, planFor(plan.source, from, `${year}-12-31`)),
    source: plan.source,
    accounts: dashboard?.accounts ?? [],
    totals,
    projects: projects.filter((project) => project.status === "open"),
    requests: (requests.data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })),
    pending: { count: pending.count ?? 0, first: (pending.data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) },
    cases: cases.data ?? [],
    activities: activities === null ? null : live,
    parts,
    people,
    activity: activity.data ?? [],
    notes: notes.data ?? [],
    years: [...new Set([...lived, ...(budgets.data ?? []).map((row) => row.year), Number(today.slice(0, 4)), year])].sort((a, b) => b - a),
  };
}
export type DirectionData = NonNullable<Awaited<ReturnType<typeof loadDirection>>>;

/** The leadership's latest notes to one team, for that team's own page. */
export async function loadNotesTo(access: MembersAccess, team: "finance" | "social") {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("direction_notes").select("id, addressed_to, body, author, created_at").eq("organization_id", access.organizationId).in("addressed_to", ["general", team]).order("created_at", { ascending: false }).limit(3);
  return data ?? [];
}

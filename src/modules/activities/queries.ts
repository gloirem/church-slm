import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { yearOf, type Activity, type FundRequest, type Line, type Speaker, type Task } from "./model";

const FIELDS =
  "id, title, category, starts_on, ends_on, dates_to_confirm, proposed, status, goal, description, theme, place, audience, lead, expected, notes, result_participants, result_new, result_cost, result_good, result_improve, closed_on, closed_by_name";

/** People who run the calendar or keep the accounts see what finance has paid. */
export const seesFunds = (access: MembersAccess) => access.can("events.manage") || access.can("events.approve") || access.can("finance.view");
export const editsCalendar = (access: MembersAccess) => access.can("events.manage") || access.can("events.approve");
export const seesCalendar = (access: MembersAccess) => access.can("events.view") || editsCalendar(access);

export async function loadActivities(access: MembersAccess): Promise<Activity[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("church_activities").select(FIELDS).eq("organization_id", access.organizationId).order("starts_on").order("title").limit(1000);
  return (data ?? []) as Activity[];
}

/** Budget lines, actions, speakers and finance requests of some activities. */
export async function loadActivityParts(access: MembersAccess, ids: string[]) {
  const empty = { lines: [] as Line[], tasks: [] as Task[], speakers: [] as Speaker[], requests: [] as FundRequest[] };
  if (!access.supabase || !access.organizationId || ids.length === 0) return empty;
  const [lines, tasks, speakers, requests] = await Promise.all([
    access.supabase.from("activity_lines").select("id, activity_id, direction, label, amount").in("activity_id", ids).order("position").limit(1000),
    access.supabase.from("activity_tasks").select("id, activity_id, label, owner, due_on, done_on, done_by_name, reference").in("activity_id", ids).order("due_on", { nullsFirst: false }).order("label").limit(1000),
    access.supabase.from("activity_speakers").select("id, activity_id, name, from_on, to_on, topic, contact").in("activity_id", ids).order("from_on", { nullsFirst: false }).order("name").limit(1000),
    seesFunds(access) ? access.supabase.rpc("act_finance", { p_organization_id: access.organizationId }) : null,
  ]);
  return {
    lines: (lines.data ?? []).map((line) => ({ ...line, amount: Number(line.amount) })),
    tasks: tasks.data ?? [],
    speakers: speakers.data ?? [],
    requests: (requests?.data ?? []).filter((request) => ids.includes(request.activity_id)).map((request) => ({ ...request, amount: Number(request.amount), usd: Number(request.usd) })),
  };
}

export async function loadActivityLog(access: MembersAccess, activityId?: string) {
  if (!access.supabase || !access.organizationId) return [];
  let query = access.supabase.from("activity_log").select("id, actor_name, action, detail, created_at").eq("organization_id", access.organizationId);
  if (activityId) query = query.eq("activity_id", activityId);
  const { data } = await query.order("created_at", { ascending: false }).limit(activityId ? 30 : 50);
  return data ?? [];
}

/** What the year's activities put in the church's budget. */
export async function loadActivityBudget(access: MembersAccess, year: number) {
  if (!access.supabase || !access.organizationId) return { count: 0, expense: 0, income: 0 };
  const { data } = await access.supabase.rpc("act_budget", { p_organization_id: access.organizationId, p_year: year });
  const rows = data ?? [];
  const sum = (field: "expense" | "income") => Math.round(rows.reduce((total, row) => total + Number(row[field]), 0) * 100) / 100;
  return { count: rows.length, expense: sum("expense"), income: sum("income") };
}

export const yearsOf = (activities: Activity[]) => [...new Set(activities.map(yearOf))].sort();

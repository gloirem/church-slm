/** Division 06: ministries and departments. Rules the screens share with the database. */

export const MEMBER_ROLES = ["leader", "assistant", "secretary", "treasurer", "coordinator", "member", "volunteer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
/** Only the church (ministries.manage) appoints these. */
export const APPOINTED_ROLES: readonly MemberRole[] = ["leader", "assistant"];
export const ACTIVITY_KINDS = ["activity", "meeting", "project"] as const;
export const ACTIVITY_STATUSES = ["planned", "done", "cancelled"] as const;
export const ITEM_KINDS = ["agenda", "minute", "decision", "action"] as const;
export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "awaiting_approval", "done", "cancelled"] as const;
export const OBJECTIVE_STATUSES = ["planned", "in_progress", "achieved", "not_achieved", "cancelled"] as const;
export const REPORT_PERIODS = ["week", "month", "quarter", "year"] as const;
/** Finance spending headings a ministry may budget and ask money under. */
export const BUDGET_RUBRICS = ["prog", "culte", "logis", "social", "admin", "constr", "autres"] as const;
export const WORKSPACE_TABS = ["overview", "activities", "tasks", "members", "plan", "reports", "budget"] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];

export const isTab = (value: unknown): value is WorkspaceTab => typeof value === "string" && (WORKSPACE_TABS as readonly string[]).includes(value);
export const isRole = (value: unknown): value is MemberRole => typeof value === "string" && (MEMBER_ROLES as readonly string[]).includes(value);

/** `year`, `q1`…`q4`, `m1`…`m12`: the periods an objective can belong to. */
export const OBJECTIVE_PERIODS = ["year", "q1", "q2", "q3", "q4", ...Array.from({ length: 12 }, (_, index) => `m${index + 1}`)] as const;

/** Sort order of the people in a ministry: leaders first. */
export function roleRank(role: string): number {
  const index = (MEMBER_ROLES as readonly string[]).indexOf(role);
  return index < 0 ? MEMBER_ROLES.length : index;
}

/** First day of the period a report covers, from any day inside it. */
export function periodStart(kind: (typeof REPORT_PERIODS)[number], day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (kind === "year") return `${y}-01-01`;
  if (kind === "quarter") return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  if (kind === "month") return `${y}-${String(m).padStart(2, "0")}-01`;
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export interface MinistryDashboard {
  my_roles: string[];
  can_manage: boolean;
  can_lead: boolean;
  can_appoint: boolean;
  can_request: boolean;
  members: number;
  volunteers: number;
  activities_planned: number;
  activities_done: number;
  tasks_open: number;
  tasks_late: number;
  tasks_awaiting: number;
  objectives: number;
  budget_status: "draft" | "submitted" | "approved" | "returned" | null;
  budget_usd: number;
  budget_approved: boolean;
  committed_usd: number;
  paid_usd: number;
  reports_submitted: number;
  requests: { id: string; reference: string | null; subject: string; currency: string; amount: number; status: string; created_at: string }[];
}

export interface MinistryOverviewRow {
  id: string;
  name: string;
  kind: string;
  branch_id: string | null;
  leader: string | null;
  members: number;
  volunteers: number;
  activities_planned: number;
  activities_done: number;
  participation: number;
  tasks_late: number;
  objectives: number;
  objectives_count: number;
  budget_usd: number;
  budget_status: string | null;
  paid_usd: number;
  committed_usd: number;
  reports_due: number;
  reports_submitted: number;
  reports_waiting: number;
}

/** Share of the approved budget already paid or committed, in whole percent (null without a budget). */
export function budgetUse(row: { budget_usd: number; paid_usd: number; committed_usd: number }): number | null {
  return row.budget_usd > 0 ? Math.round(((row.paid_usd + row.committed_usd) * 100) / row.budget_usd) : null;
}

/** Monthly reports handed in against reports due so far, in whole percent (null when none is due). */
export function reportingCompliance(row: { reports_due: number; reports_submitted: number }): number | null {
  return row.reports_due > 0 ? Math.min(100, Math.round((row.reports_submitted * 100) / row.reports_due)) : null;
}

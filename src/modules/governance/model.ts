/** Division 12 · Church Intelligence & Governance: shared names and pure helpers. */

export const GOV_TABS = ["overview", "access", "audit", "privacy"] as const;
export type GovTab = (typeof GOV_TABS)[number];
export const isGovTab = (value: unknown): value is GovTab => typeof value === "string" && (GOV_TABS as readonly string[]).includes(value);

export const PERIODS = ["month", "quarter", "year", "12m"] as const;
export type Period = (typeof PERIODS)[number];
export const isPeriod = (value: unknown): value is Period => typeof value === "string" && (PERIODS as readonly string[]).includes(value);

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** First and last day of a period, counted back from `today` (a YYYY-MM-DD date). */
export function periodRange(period: Period, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const start = (year: number, month: number) => iso(new Date(Date.UTC(year, month - 1, 1)));
  switch (period) {
    case "month":
      return { from: start(y, m), to: today };
    case "quarter":
      return { from: start(y, Math.floor((m - 1) / 3) * 3 + 1), to: today };
    case "year":
      return { from: start(y, 1), to: today };
    case "12m":
      return { from: start(y, m - 11), to: today };
  }
}

/** A figure from the dashboard: a number, the string "<5" for a withheld small count, or nothing. */
export type Figure = number | "<5" | null;
export function readFigure(value: unknown): Figure {
  if (value === "<5") return "<5";
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return null;
}

export const AUDIT_AREAS = [
  "people", "operations", "care", "reading", "academy", "ministries", "social", "evangelism", "events", "communications",
  "hr", "finance", "planning", "website", "privacy", "settings", "other",
] as const;
export type AuditArea = (typeof AUDIT_AREAS)[number];
export const isAuditArea = (value: unknown): value is AuditArea => typeof value === "string" && (AUDIT_AREAS as readonly string[]).includes(value);
/** Areas whose changed values the trail never shows (only the names of the fields). */
export const HIDDEN_AREAS: readonly AuditArea[] = ["hr", "social", "care", "evangelism", "privacy"];

export const DP_KINDS = ["access", "correction", "deletion", "objection", "consent_withdrawal", "other"] as const;
export type DpKind = (typeof DP_KINDS)[number];
export const DP_CHANNELS = ["in_person", "email", "letter", "phone"] as const;
export const DP_STATUSES = ["received", "in_review", "waiting_requester", "completed", "refused", "withdrawn"] as const;
export type DpStatus = (typeof DP_STATUSES)[number];
export const DP_OPEN: readonly DpStatus[] = ["received", "in_review", "waiting_requester"];
/** Kinds where the request must say what it is about. */
export const DP_NEEDS_DETAILS: readonly DpKind[] = ["correction", "objection", "other"];
/** Kinds that cannot be answered before the requester's identity is checked. */
export const DP_NEEDS_IDENTITY: readonly DpKind[] = ["access", "correction", "deletion"];

export const DP_TONE: Record<DpStatus, "success" | "warning" | "danger" | "info" | "neutral"> = {
  received: "warning", in_review: "info", waiting_requester: "warning", completed: "success", refused: "danger", withdrawn: "neutral",
};

/** Whole days from `today` to `due` (negative when late). */
export function daysLeft(due: string, today: string): number {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Which actions the officer is offered on a request. */
export function dpActions(request: { status: DpStatus; kind: DpKind; identity_checked_at: string | null }) {
  const open = DP_OPEN.includes(request.status);
  return {
    review: request.status === "received",
    identity: open && request.identity_checked_at === null,
    wait: request.status === "received" || request.status === "in_review",
    resume: request.status === "waiting_requester",
    complete: open && (request.identity_checked_at !== null || !DP_NEEDS_IDENTITY.includes(request.kind)),
    refuse: open,
    withdraw: open,
    export: request.kind === "access" && request.identity_checked_at !== null && request.status !== "refused" && request.status !== "withdrawn",
  };
}

/** A role's name in the reader's language. */
export function roleName(name: unknown, locale: string): string {
  if (name && typeof name === "object") {
    const map = name as Record<string, unknown>;
    const value = map[locale] ?? map.fr ?? map.en;
    if (typeof value === "string") return value;
  }
  return "";
}

// Governance documents and meetings ---------------------------------------------------------------

export const GOVERNANCE_TABS = ["documents", "meetings", "compliance", "risks", "assets", "access", "audit", "privacy"] as const;
export type GovernanceTab = (typeof GOVERNANCE_TABS)[number];
export const isGovernanceTab = (value: unknown): value is GovernanceTab => typeof value === "string" && (GOVERNANCE_TABS as readonly string[]).includes(value);

export const DOC_KINDS = ["constitution", "statutes", "policy", "appointment", "board_decision", "minutes", "resolution", "correspondence", "procedure", "other"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const ACCESS_LEVELS = ["members", "leaders", "restricted"] as const;
export const DOC_STATUSES = ["draft", "approved", "archived"] as const;
export const DOC_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  draft: "warning", approved: "success", archived: "neutral", superseded: "neutral",
};
/** Files a document version may carry, with the extension kept in the stored name. */
export const DOC_FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
export const DOC_MAX_BYTES = 5 * 1024 * 1024;

export const MEETING_BODIES = ["board", "council", "leadership", "general_assembly", "committee", "other"] as const;
export const INVITEE_ROLES = ["chair", "secretary", "member", "guest"] as const;
export const ATTENDANCE = ["present", "absent", "excused"] as const;
export const OUTCOMES = ["adopted", "rejected", "deferred"] as const;
export const MEETING_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  planned: "info", held: "success", cancelled: "neutral", none: "neutral", draft: "warning", approved: "success",
  invited: "warning", accepted: "success", declined: "neutral", present: "success", absent: "danger", excused: "neutral",
  adopted: "success", rejected: "danger", deferred: "warning", open: "warning", done: "success",
};

/** Whether a date (YYYY-MM-DD) falls within `days` days of `today`, or is already past. */
export function dueSoon(date: string | null, today: string, days: number): "past" | "soon" | null {
  if (!date) return null;
  const left = daysLeft(date, today);
  if (left < 0) return "past";
  return left <= days ? "soon" : null;
}

// Compliance, risks and assets ---------------------------------------------------------------------

export const COMPLIANCE_AREAS = ["registration", "tax", "labour", "data_protection", "safeguarding", "health_safety", "property", "finance", "insurance", "other"] as const;
export const FREQUENCIES = ["once", "monthly", "quarterly", "yearly", "every_two_years", "as_needed"] as const;
export const COMPLIANCE_STATUSES = ["pending", "compliant", "non_compliant", "not_applicable", "retired"] as const;
export const CHECK_RESULTS = ["compliant", "non_compliant", "not_applicable"] as const;
export const RETENTION_CATEGORIES = ["members", "visitors", "giving", "finance", "pastoral", "social", "hr", "academy", "events", "communications", "evangelism", "governance", "audit", "other"] as const;
export const AFTER_PERIOD = ["review", "archive", "anonymise", "delete", "keep"] as const;
export const RISK_CATEGORIES = ["financial", "operational", "legal", "safeguarding", "reputational", "health_safety", "technology", "strategic", "property", "people", "other"] as const;
export const RISK_STATUSES = ["open", "mitigating", "accepted", "closed"] as const;
export const ASSET_CATEGORIES = ["building", "land", "vehicle", "equipment", "infrastructure", "furniture", "technology", "other"] as const;
export const OWNERSHIP = ["owned", "leased", "donated", "loaned", "disputed", "other"] as const;
export const CONDITIONS = ["good", "fair", "poor", "out_of_service"] as const;
export const ASSET_STATUSES = ["in_use", "in_store", "under_repair", "disposed"] as const;
export const ASSET_EVENT_KINDS = ["maintenance", "inspection", "valuation", "insurance", "ownership", "incident", "note"] as const;

/** Band of a risk score (likelihood × impact, 1 to 25). */
export function riskLevel(score: number): "low" | "medium" | "high" | "critical" {
  if (score >= 20) return "critical";
  if (score >= 12) return "high";
  if (score >= 6) return "medium";
  return "low";
}
export const RISK_TONE = { low: "success", medium: "info", high: "warning", critical: "danger" } as const;
export const COMPLIANCE_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  pending: "warning", compliant: "success", non_compliant: "danger", not_applicable: "neutral", retired: "neutral",
  open: "warning", mitigating: "info", accepted: "neutral", closed: "success",
  in_use: "success", in_store: "neutral", under_repair: "warning", disposed: "neutral",
};

// Analytics and the report builder ------------------------------------------------------------------

export const REPORT_TABS = ["direction", "overview", "analytics", "builder"] as const;
export type ReportTab = (typeof REPORT_TABS)[number];
export const isReportTab = (value: unknown): value is ReportTab => typeof value === "string" && (REPORT_TABS as readonly string[]).includes(value);

/** The approved data sources: one metric, one permission, one documented counting rule. */
export const METRICS = {
  members_joined: { permission: "persons.view", unit: "count", area: "people" },
  visitors: { permission: "persons.view", unit: "count", area: "people" },
  baptisms: { permission: "persons.view", unit: "count", area: "people" },
  attendance_avg: { permission: "attendance.view", unit: "average", area: "attendance" },
  first_time: { permission: "attendance.view", unit: "count", area: "attendance" },
  volunteer_assignments: { permission: "services.plan", unit: "count", area: "attendance" },
  reading_days: { permission: "reading.view", unit: "count", area: "reading" },
  income_usd: { permission: "finance.view", unit: "usd", area: "finance" },
  expense_usd: { permission: "finance.view", unit: "usd", area: "finance" },
  event_checkins: { permission: "events.view", unit: "count", area: "events" },
  academy_completions: { permission: "academy.view", unit: "count", area: "academy" },
  ministry_reports: { permission: "ministries.view", unit: "count", area: "ministries" },
  gospel_responses: { permission: "evangelism.view", unit: "count", area: "evangelism" },
} as const;
export type Metric = keyof typeof METRICS;
export const METRIC_KEYS = Object.keys(METRICS) as Metric[];
export const isMetric = (value: unknown): value is Metric => typeof value === "string" && value in METRICS;

export const GRAINS = ["day", "week", "month", "quarter", "year"] as const;
export type Grain = (typeof GRAINS)[number];
export const isGrain = (value: unknown): value is Grain => typeof value === "string" && (GRAINS as readonly string[]).includes(value);
export const REPORT_PERIODS = ["month", "last_month", "quarter", "year", "last_year", "12m", "custom"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export const isReportPeriod = (value: unknown): value is ReportPeriod => typeof value === "string" && (REPORT_PERIODS as readonly string[]).includes(value);
export const GROUPS = ["none", "branch", "ministry"] as const;
export type Group = (typeof GROUPS)[number];

/** First and last day of a named period, counted from `today` (YYYY-MM-DD). `custom` needs its own dates. */
export function reportRange(period: Exclude<ReportPeriod, "custom">, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const day = (year: number, month: number, d: number) => new Date(Date.UTC(year, month - 1, d)).toISOString().slice(0, 10);
  switch (period) {
    case "last_month":
      return { from: day(y, m - 1, 1), to: day(y, m, 0) };
    case "last_year":
      return { from: day(y - 1, 1, 1), to: day(y - 1, 12, 31) };
    default:
      return periodRange(period, today);
  }
}

/** Change from a previous figure, in whole percent; null when there is nothing to compare with. */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** A period start (YYYY-MM-DD) shown for its grain. */
export function periodLabel(start: string, grain: Grain, locale: string): string {
  const [y, m, d] = start.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const tag = locale === "fr" ? "fr-FR" : "en-GB";
  if (grain === "year") return String(y);
  if (grain === "quarter") return `T${Math.floor((m - 1) / 3) + 1} ${y}`.replace("T", locale === "fr" ? "T" : "Q");
  if (grain === "month") return new Intl.DateTimeFormat(tag, { month: "short", year: "numeric", timeZone: "UTC" }).format(date);
  return new Intl.DateTimeFormat(tag, { day: "2-digit", month: "short", ...(grain === "week" ? { year: "2-digit" } : {}), timeZone: "UTC" }).format(date);
}

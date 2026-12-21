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

export const GOVERNANCE_TABS = ["documents", "meetings", "access", "audit", "privacy"] as const;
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

/** Division 03: the same lists as the database checks. No I/O here. */
export const PRAYER_CATEGORIES = ["health", "family", "work", "finances", "spiritual", "grief", "thanksgiving", "other"] as const;
export const CONFIDENTIALITY = ["shared", "pastoral", "private"] as const;
export const FOLLOW_UPS = ["prayer_only", "call", "visit", "appointment", "none"] as const;
export const PRAYER_STATUSES = ["submitted", "under_review", "assigned", "in_progress", "follow_up_required", "resolved", "closed"] as const;
export const CASE_CATEGORIES = ["marriage_family", "grief", "addiction", "spiritual", "conflict", "health", "financial", "youth", "other"] as const;
export const CASE_STATUSES = ["open", "in_progress", "follow_up", "resolved", "closed"] as const;
export const CLASSIFICATIONS = ["confidential", "highly_confidential"] as const;
export const NOTE_KINDS = ["consultation", "follow_up", "note", "action"] as const;
export const APPOINTMENT_MODES = ["in_person", "online"] as const;
export const APPOINTMENT_STATUSES = ["requested", "confirmed", "cancelled", "completed", "missed"] as const;
export const CASE_ACTIONS = ["opened", "viewed", "note_added", "status", "access_granted", "access_revoked", "reassigned"] as const;

export interface CaseFile {
  id: string;
  reference: string;
  branchId: string;
  category: string;
  classification: string;
  status: string;
  summary: string | null;
  nextFollowUpOn: string | null;
  openedAt: string;
  leadId: string;
  person: string;
  isLead: boolean;
  notesVisible: boolean;
  notes: { id: string; kind: string; body: string; authorId: string; createdAt: string }[];
  access: string[];
  events: { action: string; detail: string | null; actorId: string | null; at: string }[];
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(record) : []);

/** Reads the answer of `read_pastoral_case` without trusting its shape. */
export function parseCaseFile(value: unknown): CaseFile | null {
  const root = record(value);
  const row = record(root.case);
  const person = record(root.person);
  if (!text(row.id) || !text(row.reference)) return null;
  return {
    id: text(row.id),
    reference: text(row.reference),
    branchId: text(row.branch_id),
    category: text(row.category),
    classification: text(row.classification),
    status: text(row.status),
    summary: text(row.summary) || null,
    nextFollowUpOn: text(row.next_follow_up_on) || null,
    openedAt: text(row.opened_at),
    leadId: text(row.lead_profile_id),
    person: [text(person.last_name).toUpperCase(), text(person.first_name)].filter(Boolean).join(" "),
    isLead: root.is_lead === true,
    notesVisible: root.notes_visible === true,
    notes: list(root.notes).map((note) => ({ id: text(note.id), kind: text(note.kind), body: text(note.body), authorId: text(note.author_id), createdAt: text(note.created_at) })),
    access: list(root.access).map((entry) => text(entry.profile_id)).filter(Boolean),
    events: list(root.events).map((event) => ({ action: text(event.action), detail: text(event.detail) || null, actorId: text(event.actor_profile_id) || null, at: text(event.occurred_at) })),
  };
}

export const RULE_TRIGGERS = ["new_member", "first_time_visitor", "prayer_request", "missed_appointment", "follow_up_deadline", "discipleship_milestone"] as const;
export const ENROLLMENT_STATUSES = ["active", "paused", "completed", "withdrawn"] as const;
export const REFERRAL_KINDS = ["follow_up", "confidential"] as const;
export const REFERRAL_STATUSES = ["open", "taken", "closed"] as const;

const TOTALS = ["branches", "cases_open", "cases_follow_up_due", "prayer_pending", "prayer_in_progress", "appointments_requested", "appointments_upcoming", "reminders_open", "reminders_overdue", "referrals_open", "disciples_active", "disciples_completed", "groups"] as const;
export type CareTotals = Record<(typeof TOTALS)[number], number> & { trend: { month: string; opened: number; resolved: number }[] };

const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);

/** Reads the answer of `care_dashboard`: numbers and months, nothing else gets through. */
export function parseCareTotals(value: unknown): CareTotals {
  const root = record(value);
  const totals = Object.fromEntries(TOTALS.map((key) => [key, count(root[key])])) as Record<(typeof TOTALS)[number], number>;
  const trend = list(root.trend)
    .filter((row) => /^\d{4}-\d{2}$/.test(text(row.month)))
    .map((row) => ({ month: text(row.month), opened: count(row.opened), resolved: count(row.resolved) }));
  return { ...totals, trend };
}

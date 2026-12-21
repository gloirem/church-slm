/** Division 08 · Events & Experiences: shared constants and small helpers. */
export const EVENTS_TABS = ["overview", "events", "approvals", "settings"] as const;
export type EventsTab = (typeof EVENTS_TABS)[number];
export const isEventsTab = (value: unknown): value is EventsTab => typeof value === "string" && (EVENTS_TABS as readonly string[]).includes(value);

export const PLAN_TABS = ["plan", "programme", "team", "budget", "registrations", "door", "logistics", "results"] as const;
export type PlanTab = (typeof PLAN_TABS)[number];
export const isPlanTab = (value: unknown): value is PlanTab => typeof value === "string" && (PLAN_TABS as readonly string[]).includes(value);

export const KINDS = ["conference", "retreat", "crusade", "concert", "seminar", "youth", "children", "wedding", "funeral", "other"] as const;
export const MODES = ["none", "members", "open"] as const;
export const PLAN_STATUSES = ["draft", "submitted", "approved", "returned", "cancelled", "closed"] as const;
export const REGISTRATION_STATUSES = ["registered", "waitlisted", "cancelled"] as const;
export const SOURCES = ["member", "public", "staff"] as const;
export const CURRENCIES = ["USD", "CDF"] as const;
export const METHODS = ["cash", "mobile_money", "bank", "other"] as const;
export const TASK_CATEGORIES = ["service_preparation", "cleaning", "maintenance", "security", "technical_setup", "hospitality", "logistics", "other"] as const;
export const TICKET_CODE = /^[A-HJ-NP-Z2-9]{12}$/;

export type Kind = (typeof KINDS)[number];
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export interface EventsDashboard {
  upcoming: number;
  waiting_approval: number;
  drafts: number;
  registered: number;
  waitlisted: number;
  checked_in_90d: number;
  fees: Record<string, number>;
  rating: number | null;
  ratings: number;
}

export interface PlanSummary {
  taken: number;
  capacity: number | null;
  registrations: number;
  waitlisted: number;
  cancelled: number;
  checked_in: number;
  checked_in_people: number;
  by_source: Record<string, number>;
  budget: Record<string, number>;
  fees_received: Record<string, number>;
  actual: Record<string, number>;
  rating: number | null;
  ratings: number;
  session_attendance: number;
}

export interface CheckInResult {
  status: "checked_in" | "already" | "not_found" | "not_open" | "waitlisted" | "cancelled";
  name?: string;
  guests?: number;
  at?: string;
  by?: string | null;
  due?: number;
  currency?: string;
}

/** An event title is stored per language; fall back to the other language. */
export function eventTitle(title: unknown, locale: string): string {
  if (!title || typeof title !== "object") return "";
  const record = title as Record<string, unknown>;
  const pick = (key: string) => (typeof record[key] === "string" ? (record[key] as string).trim() : "");
  return pick(locale) || pick("fr") || pick("en");
}

/** Totals per currency from "direction:currency" keys. */
export function byCurrency(values: Record<string, number>, direction: "in" | "out"): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    const [dir, currency] = key.split(":");
    if (dir === direction && currency) out[currency] = (out[currency] ?? 0) + Number(value);
  }
  return out;
}

/** Fee due for a registration: the fee per person times the holder and guests, minus what was paid in that currency. */
export function amountDue(fee: number, guests: number, paid: number): number {
  return Math.max(Math.round((fee * (1 + guests) - paid) * 100) / 100, 0);
}

/** A typed or scanned code, cleaned: upper case, no spaces or dashes. */
export function cleanCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

import type { IconName } from "@/components/ui/icon";
import type { Locale } from "@/i18n/config";

/** Same lists as the database checks (migration `followup`). */
export const CONTACT_KINDS = ["call", "message", "visit", "meeting", "note"] as const;
export const OUTCOMES = ["integrated", "declined", "unreachable", "moved", "other"] as const;
export const FOLLOWUP_STATUSES = ["open", "completed", "closed"] as const;
export type FollowupStatus = (typeof FOLLOWUP_STATUSES)[number];

export const LOG_ICONS: Record<string, IconName> = {
  registered: "plus",
  call: "phone",
  message: "chat",
  visit: "pin",
  meeting: "users",
  note: "file",
  stage: "chevron",
  assignment: "users",
  member: "check",
  closed: "offline",
};

export interface Stage {
  id: string;
  order: number;
  code: string;
  name: string;
  dueDays: number;
}

/** A stage name in the reader's language, else the other one, else its code. */
export function stageName(name: unknown, locale: Locale, code: string): string {
  if (name && typeof name === "object") {
    const names = name as Record<string, unknown>;
    for (const key of [locale, "fr", "en"]) if (typeof names[key] === "string" && names[key]) return names[key] as string;
  }
  return code;
}

export interface VisitorQuery {
  search: string;
  stageId: string | null;
  status: FollowupStatus;
  mine: boolean;
  page: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseVisitorQuery(params: Record<string, string | string[] | undefined>): VisitorQuery {
  const status = first(params.status);
  const stage = first(params.stage);
  const page = Number.parseInt(first(params.page), 10);
  return {
    search: first(params.q).trim().slice(0, 80),
    stageId: UUID.test(stage) ? stage : null,
    status: (FOLLOWUP_STATUSES as readonly string[]).includes(status) ? (status as FollowupStatus) : "open",
    mine: first(params.mine) === "1",
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1,
  };
}

export function visitorsHref(query: VisitorQuery, page: number): string {
  const params = new URLSearchParams();
  if (query.search) params.set("q", query.search);
  if (query.stageId) params.set("stage", query.stageId);
  if (query.status !== "open") params.set("status", query.status);
  if (query.mine) params.set("mine", "1");
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/app/visitors?${text}` : "/app/visitors";
}

/** Whole days from today to an ISO date: negative when the date has passed. */
export function daysUntil(isoDate: string, today: string): number {
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

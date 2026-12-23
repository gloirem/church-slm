import type { Operator } from "@/modules/finance/model";

/** "Mon service": the short report of each department, sent from the member app. No I/O here. */

export type FieldType = "n" | "y" | "t";
export interface ServiceField {
  k: string;
  t: FieldType;
  l: { fr?: string; en?: string };
  r?: boolean;
}
export type ServiceTarget = "none" | "attendance" | "offering";
export type ServiceState = "sent" | "returned" | "approved" | "rejected";
export interface MoneyLine {
  category: string;
  currency: "USD" | "CDF";
  amount: string | number;
}
/** A payment the counters read on the church's phone. */
export interface MobileLine extends MoneyLine {
  provider: Operator;
  reference: string;
}
export type Answers = Record<string, unknown> & { lines?: MoneyLine[]; mobile?: MobileLine[] };
export interface Department {
  id: string;
  name: string;
  form: { fields: ServiceField[]; discreet: boolean; who: "all" | "leaders"; own: boolean; target: ServiceTarget };
}
export interface MyReport {
  id: string;
  ministry_id: string;
  held_on: string;
  occasion: string | null;
  target: ServiceTarget;
  state: ServiceState;
  answers: Answers;
  note: string | null;
  witness: string | null;
  decision_note: string | null;
  sent_at: string;
}
export interface MyService {
  departments: Department[];
  /** Operators on which the church receives gifts; absent for an older answer. */
  operators?: Operator[];
  services: { weekday: number; label: { fr?: string; en?: string } }[];
  reports: MyReport[];
}
export interface WeekReport {
  id: string;
  held_on: string;
  occasion: string | null;
  state: ServiceState;
  sent_by_name: string;
  sent_at: string;
  branch_name: string;
  form: ServiceField[];
  decision_note: string | null;
  decided_by_name: string | null;
  note: string | null;
  answers: Answers | null;
  can_decide: boolean;
}
export interface WeekDepartment {
  id: string;
  name: string;
  target: ServiceTarget;
  can_edit: boolean;
  people: number;
  logins: number;
  reports: WeekReport[];
}

/** What the phone sends, and keeps while there is no network. */
export interface ReportPayload {
  clientRef: string;
  ministryId: string;
  reportId: string | null;
  heldOn: string;
  occasion: string | null;
  answers: Answers;
  note: string | null;
  witness: string | null;
}
export type SendResult = { ok: true } | { ok: false; error: SendError };
export const SEND_ERRORS = ["invalid", "duplicate", "closed", "referenceUsed", "noAccount", "monthClosed", "notAllowed", "signedOut", "failed"] as const;
export type SendError = (typeof SEND_ERRORS)[number];

export const STATE_TONE = { sent: "info", returned: "warning", approved: "success", rejected: "danger" } as const;

export const labelOf = (label: { fr?: string; en?: string }, locale: string) => (locale === "en" ? label.en || label.fr : label.fr || label.en) ?? "";

const DAY = 86_400_000;
const at = (day: string) => new Date(`${day}T12:00:00Z`);
export const weekdayOf = (day: string) => at(day).getUTCDay();
export const addDays = (day: string, count: number) => new Date(at(day).getTime() + count * DAY).toISOString().slice(0, 10);
/** Weeks run from Monday to Sunday, so a Sunday closes its own week. */
export const weekStart = (day: string) => addDays(day, -((weekdayOf(day) + 6) % 7));
export const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(at(value).getTime());

/** Today if the church meets today, else the last day it met: what a report is most likely about. */
export function likelyDay(today: string, services: MyService["services"]): string {
  for (let back = 0; back < 7; back += 1) {
    const day = addDays(today, -back);
    if (services.some((service) => service.weekday === weekdayOf(day))) return day;
  }
  return today;
}

export const ATTENDANCE_KEYS = ["men", "women", "children"] as const;
/** First-time visitors are already among the men, women and children. */
export const attendanceTotal = (answers: Record<string, unknown>) => ATTENDANCE_KEYS.reduce((sum, key) => sum + (Number(answers[key]) || 0), 0);

export function moneyTotals(lines: MoneyLine[] | undefined): Record<"USD" | "CDF", number> {
  const totals = { USD: 0, CDF: 0 };
  for (const line of lines ?? []) totals[line.currency] += Number(line.amount) || 0;
  return totals;
}

export const OUTBOX_KEY = "cos-service-outbox";
export function parseOutbox(raw: string | null): ReportPayload[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is ReportPayload => Boolean(item && typeof item === "object" && "clientRef" in item && "ministryId" in item)) : [];
  } catch {
    return [];
  }
}

export const MAX_FIELDS = 10;
/** The editor's rows as questions; empty rows are dropped, keys of existing questions stay. */
export function fieldsFrom(form: Record<string, string>, previous: ServiceField[]): ServiceField[] {
  const used = new Set<string>();
  const fields: ServiceField[] = [];
  for (let index = 0; index < MAX_FIELDS; index += 1) {
    const label = (form[`label_${index}`] ?? "").trim().slice(0, 80);
    if (!label) continue;
    const type = form[`type_${index}`];
    const known = previous.find((field) => field.k === form[`key_${index}`]);
    let key = known?.k ?? (label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").slice(0, 24) || "question");
    while (used.has(key)) key = `${key.slice(0, 24)}_${index}`;
    used.add(key);
    fields.push({
      k: key,
      t: type === "y" || type === "t" ? type : "n",
      l: known && known.l.fr === label ? known.l : { fr: label, en: label },
      r: form[`required_${index}`] === "on",
    });
  }
  return fields;
}

/** The church's yearly calendar: activities followed like projects, from the first idea to the review. */

/** Category keys with their colour in the calendar. */
export const CATEGORIES = { priere: "#257de0", seminaire: "#6a4ce2", fete: "#f47230", retraite: "#00b894", evang: "#ec4647", famille: "#ee7fac", jeunesse: "#008a17", culte: "#f2a600" } as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];
export const isCategory = (value: unknown): value is Category => typeof value === "string" && value in CATEGORIES;
export const VIEWS = ["year", "month", "list"] as const;
export type View = (typeof VIEWS)[number];
export const isView = (value: unknown): value is View => typeof value === "string" && (VIEWS as readonly string[]).includes(value);
export const LOG_ACTIONS = ["added", "changed", "removed", "line_added", "line_changed", "line_removed", "task_added", "task_changed", "task_done", "task_reopened", "task_removed", "tasks_created", "results", "closed", "reopened", "validated", "copied", "closed_past", "funds"] as const;
export type LogAction = (typeof LOG_ACTIONS)[number];

export interface Activity {
  id: string;
  title: string;
  category: Category;
  starts_on: string;
  ends_on: string;
  dates_to_confirm: boolean;
  proposed: boolean;
  status: string;
  goal: string | null;
  description: string | null;
  theme: string | null;
  place: string | null;
  audience: string | null;
  lead: string | null;
  expected: number | null;
  notes: string | null;
  result_participants: number | null;
  result_new: number | null;
  result_cost: number | null;
  result_good: string | null;
  result_improve: string | null;
  closed_on: string | null;
  closed_by_name: string | null;
}
export interface Speaker { id: string; activity_id: string; name: string; from_on: string | null; to_on: string | null; topic: string | null; contact: string | null }
export interface Line { id: string; activity_id: string; direction: string; label: string; amount: number }
export interface Task { id: string; activity_id: string; label: string; owner: string | null; due_on: string | null; done_on: string | null; done_by_name: string | null; reference: string | null }
export interface FundRequest { activity_id: string; request_id: string; reference: string; subject: string; amount: number; currency: string; usd: number; status: string }

const DAY = 86400000;
const stamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const addDays = (date: string, days: number) => new Date(stamp(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((stamp(to) - stamp(from)) / DAY);
export const lengthOf = (activity: Pick<Activity, "starts_on" | "ends_on">) => daysBetween(activity.starts_on, activity.ends_on) + 1;
export const yearOf = (activity: Pick<Activity, "starts_on">) => Number(activity.starts_on.slice(0, 4));

export type ActivityState = "cancelled" | "done" | "upcoming" | "ongoing" | "ended";
/** `ended` is over but not closed: its results are still expected. */
export function stateOf(activity: Pick<Activity, "status" | "starts_on" | "ends_on">, today: string): ActivityState {
  if (activity.status === "cancelled" || activity.status === "done") return activity.status;
  if (activity.starts_on > today) return "upcoming";
  return activity.ends_on < today ? "ended" : "ongoing";
}

export type TaskState = "done" | "late" | "today" | "soon" | "undated";
export function taskState(task: Pick<Task, "done_on" | "due_on">, today: string): { state: TaskState; days: number } {
  if (task.done_on) return { state: "done", days: 0 };
  if (!task.due_on) return { state: "undated", days: 0 };
  const days = daysBetween(today, task.due_on);
  return days < 0 ? { state: "late", days: -days } : days === 0 ? { state: "today", days } : { state: "soon", days };
}

/** The year shown first: from November on, next year's calendar if it has already begun. */
export function defaultYear(today: string, years: number[]): number {
  const year = Number(today.slice(0, 4));
  return Number(today.slice(5, 7)) >= 11 && years.includes(year + 1) ? year + 1 : year;
}

const cents = (value: number) => Math.round(value * 100) / 100;
export const sumLines = (lines: Pick<Line, "direction" | "amount">[], direction: "in" | "out") => cents(lines.reduce((sum, line) => sum + (line.direction === direction ? line.amount : 0), 0));

/** What finance has paid, and what is asked for or authorised but not paid yet. */
export function fundsOf(requests: Pick<FundRequest, "status" | "usd">[]) {
  const total = (statuses: string[]) => cents(requests.reduce((sum, request) => sum + (statuses.includes(request.status) ? request.usd : 0), 0));
  return { paid: total(["paid"]), engaged: total(["in_progress", "authorized"]) };
}

/** Days with nobody to speak. Asked only when every speaker has a period, otherwise nothing can be said. */
export function daysWithoutSpeaker(activity: Pick<Activity, "starts_on" | "ends_on">, speakers: Pick<Speaker, "from_on" | "to_on">[]): string[] {
  if (speakers.length === 0 || speakers.some((speaker) => !speaker.from_on || !speaker.to_on)) return [];
  const free: string[] = [];
  for (let day = activity.starts_on; day <= activity.ends_on; day = addDays(day, 1)) if (!speakers.some((speaker) => speaker.from_on! <= day && day <= speaker.to_on!)) free.push(day);
  return free;
}

/** Where a bar sits in a year, in percent of its width. */
export function barIn(year: number, from: string, to: string): { left: number; width: number } {
  const first = `${year}-01-01`;
  const total = daysBetween(first, `${year + 1}-01-01`);
  const start = Math.max(0, daysBetween(first, from));
  const end = Math.min(total, daysBetween(first, to) + 1);
  return { left: (start * 100) / total, width: Math.max(0, ((end - start) * 100) / total) };
}

/** The weeks of a month, Monday first; days of the neighbouring months fill the ends. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const weekday = (new Date(stamp(first)).getUTCDay() + 6) % 7;
  const weeks: string[][] = [];
  for (let day = addDays(first, -weekday); day.slice(0, 7) <= month; day = addDays(day, 7)) weeks.push(Array.from({ length: 7 }, (_, index) => addDays(day, index)));
  return weeks;
}
export function shiftMonth(month: string, by: number): string {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + by, 1)).toISOString().slice(0, 7);
}

const escapeText = (value: string) => value.replace(/[\\;,]/g, (sign) => `\\${sign}`).replace(/\r?\n/g, "\\n");
/** Lines of a calendar file hold at most 75 bytes; longer ones continue after a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const letter of line) {
    const weight = new TextEncoder().encode(letter).length;
    if (size + weight > 73) {
      parts.push(part);
      part = "";
      size = 0;
    }
    part += letter;
    size += weight;
  }
  return [...parts, part].join("\r\n ");
}
export interface CalendarEntry { id: string; title: string; from: string; to: string; details: string; place: string | null; category: string }
/** The calendar as a file that phones and computers open in their own calendar. */
export function calendarFile(name: string, entries: CalendarEntry[], today: string): string {
  const compact = (date: string) => date.replaceAll("-", "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//EYANO//Church OS//FR", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${escapeText(name)}`]
    .concat(
      entries.flatMap((entry) => [
        "BEGIN:VEVENT",
        `UID:${entry.id}@eyano-church-os`,
        `DTSTAMP:${compact(today)}T000000Z`,
        `DTSTART;VALUE=DATE:${compact(entry.from)}`,
        `DTEND;VALUE=DATE:${compact(addDays(entry.to, 1))}`,
        `SUMMARY:${escapeText(entry.title)}`,
        ...(entry.details ? [`DESCRIPTION:${escapeText(entry.details)}`] : []),
        ...(entry.place ? [`LOCATION:${escapeText(entry.place)}`] : []),
        `CATEGORIES:${escapeText(entry.category)}`,
        "END:VEVENT",
      ]),
    )
    .concat("END:VCALENDAR", "")
    .map(fold)
    .join("\r\n");
}

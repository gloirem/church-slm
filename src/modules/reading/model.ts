/** Bible reading: date arithmetic, streaks and milestones. No I/O here. */

export const PLAN_STATUSES = ["draft", "published", "archived"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const isPlanStatus = (value: unknown): value is PlanStatus =>
  typeof value === "string" && (PLAN_STATUSES as readonly string[]).includes(value);

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Day of the plan that falls on `date` (1 = the start date). Before the start: 0 or less. */
export function dayNumberOn(startsOn: string, date: string): number {
  return Math.round((utc(date) - utc(startsOn)) / DAY) + 1;
}

/** Calendar date of day `n` of the plan. */
export function dayDate(startsOn: string, dayNumber: number): string {
  return new Date(utc(startsOn) + (dayNumber - 1) * DAY).toISOString().slice(0, 10);
}

/** Today in the church's time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Days read in a row, ending today or yesterday (today's reading may not be
 * done yet). Counted on the plan's days, not on when the button was pressed,
 * so catching up a past day repairs the row.
 */
export function streak(completedDays: readonly number[], todayDay: number): number {
  const done = new Set(completedDays);
  let day = done.has(todayDay) ? todayDay : todayDay - 1;
  let count = 0;
  while (day >= 1 && done.has(day)) {
    count += 1;
    day -= 1;
  }
  return count;
}

export const MILESTONES = ["p25", "p50", "p75", "p100", "d30"] as const;
export type Milestone = (typeof MILESTONES)[number];

/** Milestones reached with `completed` readings in a plan of `totalDays`. */
export function milestonesReached(completed: number, totalDays: number): Milestone[] {
  if (totalDays <= 0) return [];
  const share = completed / totalDays;
  return MILESTONES.filter((milestone) =>
    milestone === "d30" ? completed >= 30 : share >= Number(milestone.slice(1)) / 100,
  );
}

/** Readers who "would appreciate encouragement": nothing read for this many days (design: 7, then 14). */
export const QUIET_DAYS = 7;

export function daysSince(date: string | null, today: string): number | null {
  return date ? Math.round((utc(today) - utc(date)) / DAY) : null;
}

/**
 * Days typed in bulk, one per line: `Jean 3:1-21` or `Jean 3:1-21 | a short word`.
 * Empty lines are skipped; at most 400 lines.
 */
export function parseReadingLines(text: string): { reference: string; note: string | null }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 400)
    .map((line) => {
      const [reference, ...rest] = line.split("|");
      const note = rest.join("|").trim();
      return { reference: reference.trim().slice(0, 160), note: note ? note.slice(0, 600) : null };
    })
    .filter((day) => day.reference !== "");
}

/** The follow-up timetable of the church: call within 2 days of the meeting, visit 7, class 30, baptism 90, joined 120. */
export const STEPS = [
  { step: "call", days: 2 },
  { step: "visit", days: 7 },
  { step: "class", days: 30 },
  { step: "baptism", days: 90 },
  { step: "joined", days: 120 },
] as const;
export type Step = (typeof STEPS)[number]["step"];

export interface Followed {
  id: string;
  responded_on: string;
  requests: string[];
  follow_up_status: string | null;
  consent_follow_up: boolean;
  consent_withdrawn_at: string | null;
}
export interface StepDone {
  response_id: string;
  step: string;
  done_on: string;
}
const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

/** Rank of the furthest step done; -1 when only the meeting is recorded. */
export const stageOf = (id: string, done: StepDone[]) => STEPS.reduce((last, row, index) => (done.some((step) => step.response_id === id && step.step === row.step) ? index : last), -1);

/** What comes next for this person, and by when. Nothing without consent, once ended, or for someone who has a church. */
export function nextStep(person: Followed, done: StepDone[], today: string): { step: Step; due: string; late: boolean } | null {
  if (!person.consent_follow_up || person.consent_withdrawn_at) return null;
  if (["paused", "declined", "closed", "connected"].includes(person.follow_up_status ?? "")) return null;
  if (person.requests.includes("churched")) return null;
  const next = STEPS[stageOf(person.id, done) + 1];
  if (!next) return null;
  const due = addDays(person.responded_on, next.days);
  return { step: next.step, due, late: due < today };
}

/** Text for a spreadsheet: quoted, and never read as a formula. */
export function csv(rows: (string | number | null | undefined)[][]): string {
  const cell = (value: string | number | null | undefined) => {
    const text = value === null || value === undefined ? "" : String(value);
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return rows.map((row) => row.map(cell).join(";")).join("\r\n");
}

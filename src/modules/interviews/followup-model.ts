/** Around an interview: needs (groups of people) and follow-ups entrusted to someone. No I/O here. */
export type AssignmentStatus = "open" | "done" | "returned" | "withdrawn";

export const ASSIGNMENT_LABEL: Record<AssignmentStatus, string> = { open: "En cours", done: "Terminé", returned: "Rendu au pasteur", withdrawn: "Repris" };
export const ASSIGNMENT_TONE = { open: "info", done: "success", returned: "warning", withdrawn: "neutral" } as const;

export const isLate = (row: { status: string; due_on: string | null }, today: string) => row.status === "open" && row.due_on !== null && row.due_on < today;

/** The value a form sends for a person: "m:<id>" for the register, "x:<name>" for someone outside it. */
export const personValue = (row: { person_id: string | null; external_name: string | null }) => (row.person_id ? `m:${row.person_id}` : `x:${row.external_name ?? ""}`);

/** Late first, then handed back, then by date, then what is over. */
export function sortAssignments<T extends { status: string; due_on: string | null; created_at: string }>(rows: T[], today: string): T[] {
  const rank = (row: T) => (isLate(row, today) ? 0 : row.status === "returned" ? 1 : row.status === "open" ? 2 : 3);
  return [...rows].sort((a, b) => rank(a) - rank(b) || (rank(a) === 3 ? b.created_at.localeCompare(a.created_at) : (a.due_on ?? "9").localeCompare(b.due_on ?? "9") || b.created_at.localeCompare(a.created_at)));
}

/** An invitation to open the page: no name and no subject, as it travels outside the app. */
export const nudge = (name: string, link: string) => `Bonjour ${name}, un suivi vous attend dans l’application de l’église : ${link}`;

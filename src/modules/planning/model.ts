/** Division 13: the same lists as the database checks. No I/O here. */
export const ENTRY_KINDS = ["meeting", "visit", "service", "preaching", "travel", "study", "personal", "other"] as const;
export const SLOT_STATUSES = ["planned", "confirmed", "done", "cancelled"] as const;
export const INCOMING_STATUSES = ["received", "under_review", "tentative", "accepted", "declined", "confirmed", "completed", "cancelled"] as const;
export const OUTGOING_STATUSES = ["draft", "approved", "sent", "no_reply", "accepted", "declined", "confirmed", "completed", "cancelled"] as const;
export const INVITATION_STATUSES = [...new Set([...INCOMING_STATUSES, ...OUTGOING_STATUSES])];
export const OPEN_INVITATION = (status: string) => !["declined", "completed", "cancelled"].includes(status);

/** The statuses an invitation of this direction may take (the database refuses the others). */
export function statusesFor(direction: string): readonly string[] {
  return direction === "outgoing" ? OUTGOING_STATUSES : INCOMING_STATUSES;
}

/** Days of an agenda, in order, each with its entries; `day` is the church's own date. */
export function groupByDay<T extends { starts_at: string }>(rows: T[], timeZone: string): { day: string; rows: T[] }[] {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone });
  const days = new Map<string, T[]>();
  for (const row of [...rows].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const day = format.format(new Date(row.starts_at));
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  return [...days].map(([day, list]) => ({ day, rows: list }));
}

/** Rough reading time of a sermon text, at 130 spoken words a minute. */
export function speakingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return words === 0 ? 0 : Math.max(1, Math.round(words / 130));
}

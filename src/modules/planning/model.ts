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

export interface AgendaLine { starts_at: string; ends_at: string; title: string | null; place: string | null; is_private: boolean; source: string }

/**
 * The agenda as a message to send. Private entries and pastoral interviews
 * are only "busy"; with `busyOnly`, every entry is.
 */
export function agendaText(rows: AgendaLine[], options: { title: string; busy: string; none: string; allDay: string; locale: string; timeZone: string; busyOnly: boolean; from: string; to: string }): string {
  const time = new Intl.DateTimeFormat(options.locale, { timeZone: options.timeZone, hour: "2-digit", minute: "2-digit" });
  const day = new Intl.DateTimeFormat(options.locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const days = groupByDay(rows, options.timeZone).filter((group) => group.day >= options.from && group.day <= options.to);
  const lines = days.map((group) => {
    const label = day.format(new Date(`${group.day}T00:00:00Z`));
    return [
      `*${label.charAt(0).toUpperCase()}${label.slice(1)}*`,
      ...group.rows.map((row) => {
        const whole = Date.parse(row.ends_at) - Date.parse(row.starts_at) >= 86_400_000 && time.format(new Date(row.starts_at)) === time.format(new Date(row.ends_at));
        const hidden = options.busyOnly || row.is_private || !row.title;
        return `• ${whole ? options.allDay : `${time.format(new Date(row.starts_at))} – ${time.format(new Date(row.ends_at))}`} : ${hidden ? options.busy : [row.title, row.place].filter(Boolean).join(", ")}`;
      }),
    ].join("\n");
  });
  return [options.title, ...(lines.length ? lines : [options.none])].join("\n\n");
}

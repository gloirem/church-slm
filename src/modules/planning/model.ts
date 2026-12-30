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

/** Time already taken, in the church's own time: "2026-12-31T14:00". */
export interface Taken { from: string; to: string; text: string }
export const overlaps = (taken: Taken[], day: string, from: string, to: string) => (day && from && to ? taken.filter((one) => one.from < `${day}T${to}` && one.to > `${day}T${from}`) : []);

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

/** The parts of the pastor's planning, one at a time on the page. */
export const PLANNING_TABS = ["calls", "programme", "agenda", "preaching"] as const;
export type PlanningTab = (typeof PLANNING_TABS)[number];

/** The parts of the preaching tab, one at a time too. */
export const PREACHING_PARTS = ["prepare", "who", "invitations", "bible"] as const;
export type PreachingPart = (typeof PREACHING_PARTS)[number];

/** The next Sundays, today included. */
export function sundaysFrom(today: string, count: number, add: (day: string, days: number) => string): string[] {
  const first = add(today, (7 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7);
  return Array.from({ length: count }, (_, index) => add(first, index * 7));
}

/** What can usefully be pressed next, instead of a list of every state. */
export function nextSlotSteps(status: (typeof SLOT_STATUSES)[number], passed: boolean): (typeof SLOT_STATUSES)[number][] {
  if (status === "done") return [];
  if (status === "cancelled") return ["planned"];
  return [passed ? "done" : status === "planned" ? "confirmed" : null, "cancelled"].filter((step): step is "done" | "confirmed" | "cancelled" => step !== null);
}
export function nextInvitationSteps(direction: string, status: string): ("sent" | "accepted" | "declined" | "completed")[] {
  if (!OPEN_INVITATION(status)) return [];
  if (["accepted", "confirmed"].includes(status)) return ["completed"];
  return direction === "outgoing" && ["draft", "approved"].includes(status) ? ["sent"] : ["accepted", "declined"];
}

export interface CallReminder { id: string; person_id: string | null; name: string; phone: string | null; reason: string | null; call_on: string; call_at: string | null; done_at: string | null }

const byWhen = (a: CallReminder, b: CallReminder) => a.call_on.localeCompare(b.call_on) || (a.call_at ?? "99").localeCompare(b.call_at ?? "99") || a.name.localeCompare(b.name);

/** People to call back: the forgotten ones, today's, those to come, and the last calls made. */
export function sortCalls(rows: CallReminder[], today: string) {
  const waiting = rows.filter((row) => !row.done_at).sort(byWhen);
  return {
    late: waiting.filter((row) => row.call_on < today),
    today: waiting.filter((row) => row.call_on === today),
    later: waiting.filter((row) => row.call_on > today),
    done: rows.filter((row) => row.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)),
  };
}

const escapeText = (text: string) => text.replace(/[\\;,]/g, (sign) => `\\${sign}`).replace(/\r?\n/g, "\\n");

/** A reminder for the phone's own calendar, which rings at the hour (nine o'clock when none is given). */
export function callFile(row: CallReminder, title: string, now: Date = new Date()): string {
  const day = row.call_on.replaceAll("-", "");
  const [hour, minute] = (row.call_at ?? "09:00").split(":").map(Number);
  const end = Math.min(hour * 60 + minute + 15, 23 * 60 + 59);
  const clock = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}${String(total % 60).padStart(2, "0")}00`;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//EYANO TECH//Church OS//FR", "BEGIN:VEVENT",
    `UID:${row.id}@church-os`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART:${day}T${clock(hour * 60 + minute)}`, `DTEND:${day}T${clock(end)}`, `SUMMARY:${escapeText(title)}`,
    ...(row.phone ? [`DESCRIPTION:${escapeText(row.phone)}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(title)}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

/** "Pasteur A, Pasteur B" or one name a line: the speakers of a programme. */
export const speakerNames = (text: string) => [...new Set(text.split(/[,;\n]/).map((name) => name.trim().slice(0, 160)).filter(Boolean))].slice(0, 40);

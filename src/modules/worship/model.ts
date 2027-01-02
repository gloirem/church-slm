/** Worship department: rehearsals, songs, lists for the services. Rules shared by the screens. No I/O here. */
import type { Tone } from "@/components/ui/status-chip";

/** Departments that sing, by their code. */
export const isWorshipDepartment = (code: string) => /^(louange|worship|praise|choral|choir|choeur|adoration)/.test(code);

export const WORSHIP_TABS = ["rehearsals", "learn", "songs", "programmes"] as const;
export type WorshipTab = (typeof WORSHIP_TABS)[number];
export const isWorshipTab = (value: unknown): value is WorshipTab => typeof value === "string" && (WORSHIP_TABS as readonly string[]).includes(value);

export const PRESENCE = ["present", "absent", "excused"] as const;
export type Presence = (typeof PRESENCE)[number];
export const FILE_PARTS = ["all", "soprano", "alto", "tenor", "bass", "piano", "guitar", "bass_guitar", "drums", "brass", "strings", "other"] as const;
export type FilePart = (typeof FILE_PARTS)[number];
export const TEAM_PARTS = ["leader", "soprano", "alto", "tenor", "bass", "piano", "guitar", "bass_guitar", "drums", "brass", "strings", "sound", "other"] as const;
export type TeamPart = (typeof TEAM_PARTS)[number];
export const MOMENTS = ["opening", "praise", "worship", "offering", "communion", "closing", "other"] as const;
export type Moment = (typeof MOMENTS)[number];
export const APPROVERS = ["leader", "pastor", "either"] as const;
export type Approver = (typeof APPROVERS)[number];
export const PROGRAMME_STATUSES = ["draft", "submitted", "approved", "returned"] as const;
export type ProgrammeStatus = (typeof PROGRAMME_STATUSES)[number];
export const STATUS_TONE: Record<ProgrammeStatus, Tone> = { draft: "neutral", submitted: "info", approved: "success", returned: "danger" };
/** The songs of a list can be changed. */
export const isOpenList = (status: string) => status === "draft" || status === "returned";

export const FILE_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export interface WorshipAccess { staff: boolean; approver: boolean; manages: boolean; has_leader: boolean; who: Approver }
export interface Slot { id: string; weekday: number; starts_at: string; ends_at: string | null; location: string | null; label: string | null; from_on: string; until_on: string | null }
export interface RehearsalRow { id: string; slot_id: string | null; held_on: string; starts_at: string | null; ends_at: string | null; location: string | null; label: string | null; note: string | null; cancelled: boolean }
/** One date: `id` is null while nothing was recorded for it yet. */
export interface Rehearsal extends Omit<RehearsalRow, "id"> { id: string | null }

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** Every rehearsal between two dates: the recorded ones, and the weekly ones nothing was recorded for. */
export function rehearsalsBetween(slots: readonly Slot[], rows: readonly RehearsalRow[], from: string, to: string): Rehearsal[] {
  const known = new Set(rows.map((row) => `${row.slot_id}:${row.held_on}`));
  const found: Rehearsal[] = rows.filter((row) => row.held_on >= from && row.held_on <= to);
  for (const slot of slots) {
    for (let day = addDays(from, (slot.weekday - weekdayOf(from) + 7) % 7); day <= to; day = addDays(day, 7)) {
      if (day < slot.from_on || (slot.until_on && day > slot.until_on) || known.has(`${slot.id}:${day}`)) continue;
      found.push({ id: null, slot_id: slot.id, held_on: day, starts_at: slot.starts_at, ends_at: slot.ends_at, location: slot.location, label: slot.label, note: null, cancelled: false });
    }
  }
  return found.sort((a, b) => a.held_on.localeCompare(b.held_on) || (a.starts_at ?? "").localeCompare(b.starts_at ?? ""));
}

/** How a date is named in an address and in an action: its row, or its weekly time and day. */
export const rehearsalRef = (row: Pick<Rehearsal, "id" | "slot_id" | "held_on">) => row.id ?? `${row.slot_id}:${row.held_on}`;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export function readRef(ref: string): { id: string } | { slot: string; on: string } | null {
  if (new RegExp(`^${UUID}$`, "i").test(ref)) return { id: ref };
  const match = new RegExp(`^(${UUID}):(\\d{4}-\\d{2}-\\d{2})$`, "i").exec(ref);
  return match ? { slot: match[1]!, on: match[2]! } : null;
}

export interface Rate { person_id: string; present: number; absent: number; excused: number; percent: number }
/** Presence of each person over the lists given; an excused absence does not count against anyone. */
export function presenceRates(marks: readonly { person_id: string; state: string }[]): Map<string, Rate> {
  const rates = new Map<string, Rate>();
  for (const mark of marks) {
    const rate = rates.get(mark.person_id) ?? { person_id: mark.person_id, present: 0, absent: 0, excused: 0, percent: 0 };
    if ((PRESENCE as readonly string[]).includes(mark.state)) rate[mark.state as Presence] += 1;
    rates.set(mark.person_id, rate);
  }
  for (const rate of rates.values()) rate.percent = rate.present + rate.absent > 0 ? Math.round((rate.present * 100) / (rate.present + rate.absent)) : 0;
  return rates;
}

/** The songs to rehearse: those of the coming lists, soonest first, then those added by hand. */
export function songsToLearn(
  lists: readonly { id: string; held_on: string; title: string; status: string; songs: readonly { song_id: string }[] }[],
  byHand: readonly { song_id: string }[],
  today: string,
): { song_id: string; lists: { id: string; held_on: string; title: string; status: string }[]; byHand: boolean }[] {
  const result = new Map<string, { song_id: string; lists: { id: string; held_on: string; title: string; status: string }[]; byHand: boolean }>();
  for (const list of [...lists].filter((row) => row.held_on >= today).sort((a, b) => a.held_on.localeCompare(b.held_on))) {
    for (const { song_id } of list.songs) {
      const entry = result.get(song_id) ?? { song_id, lists: [], byHand: false };
      if (!entry.lists.some((row) => row.id === list.id)) entry.lists.push({ id: list.id, held_on: list.held_on, title: list.title, status: list.status });
      result.set(song_id, entry);
    }
  }
  for (const { song_id } of byHand) {
    const entry = result.get(song_id);
    if (entry) entry.byHand = true;
    else result.set(song_id, { song_id, lists: [], byHand: true });
  }
  return [...result.values()];
}

/** The same rows with one moved up or down. */
export function moved<T extends { id: string }>(rows: readonly T[], id: string, step: -1 | 1): T[] {
  const next = [...rows];
  const from = next.findIndex((row) => row.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Search in the title, the author and the words. */
export const matchesSong = (song: { title: string; author: string | null; lyrics: string | null }, query: string) =>
  !query.trim() || plain([song.title, song.author, song.lyrics].filter(Boolean).join(" ")).includes(plain(query.trim()));

/** Division 02: the same lists as the database checks. No I/O here. */
export const SERVICE_TYPES = ["sunday", "midweek", "prayer", "special", "communion", "baptism", "conference", "worship"] as const;
export const ITEM_TYPES = ["opening_prayer", "praise_worship", "announcements", "scripture_reading", "testimonies", "sermon", "offering", "communion", "closing_prayer", "other"] as const;
export const SERVICE_ROLES = ["preacher", "worship_leader", "musician", "usher", "prayer_leader", "media", "coordinator", "children", "hospitality", "security", "other"] as const;
export const ASSIGNMENT_STATUSES = ["assigned", "confirmed", "declined", "substitute_requested"] as const;
export const RESOURCE_KINDS = ["room", "hall", "classroom", "office", "vehicle", "sound", "instrument", "furniture", "projector", "other"] as const;
export const CONDITIONS = ["good", "fair", "poor", "out_of_service"] as const;
export const TASK_CATEGORIES = ["service_preparation", "cleaning", "maintenance", "security", "technical_setup", "hospitality", "logistics", "other"] as const;
export const RELEASE_OUTCOMES = ["released", "released_override", "refused_not_authorized", "refused_wrong_code", "refused_locked"] as const;
export type ReleaseOutcome = (typeof RELEASE_OUTCOMES)[number];

export const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  list.find((item) => item === value) ?? fallback;

/**
 * A date and a time typed in the church's time zone → the instant, as ISO text.
 * (Kolwezi has no daylight saving, but the calculation holds where there is one.)
 */
export function zonedInstant(date: string, time: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const guess = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(guess)) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(guess))
      .map((part) => [part.type, part.value]),
  );
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
  return new Date(guess - (shown - guess)).toISOString();
}

/** Under 18 on the given day (YYYY-MM-DD). A person with no date of birth is offered too: the desk decides. */
export function isMinor(born: string | null, today: string): boolean {
  if (!born) return true;
  const cutoff = `${String(Number(today.slice(0, 4)) - 18).padStart(4, "0")}${today.slice(4)}`;
  return born > cutoff;
}

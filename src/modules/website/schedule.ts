import type { NextService, ServiceSlot } from "./types";

export interface LocalNow {
  /** YYYY-MM-DD in the given time zone. */
  date: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** HH:MM, 24-hour. */
  time: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function localNow(now: Date, timeZone: string): LocalNow {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday: WEEKDAYS.indexOf(part("weekday")),
    time: `${part("hour")}:${part("minute")}`,
  };
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The next day with a service, with that day's remaining services. A service
 * counts for today until it ends (or until it starts when no end is known).
 */
export function nextService(slots: ServiceSlot[], now: Date, timeZone: string): NextService | null {
  const local = localNow(now, timeZone);
  for (let offset = 0; offset <= 7; offset += 1) {
    const weekday = (local.weekday + offset) % 7;
    const sameDay = slots
      .filter((slot) => slot.weekday === weekday && (offset > 0 || (slot.endTime ?? slot.time) > local.time))
      .sort((a, b) => a.time.localeCompare(b.time));
    if (sameDay.length > 0) return { date: addDays(local.date, offset), isToday: offset === 0, slots: sameDay };
  }
  return null;
}

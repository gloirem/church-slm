/** "samedi 26 décembre 2026 · 09:00 – 10:00" in the church's own clock. */
export function slotLabel(start: string, end: string | null, locale: string, timeZone: string): string {
  const date = new Intl.DateTimeFormat(locale, { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(start));
  const time = (value: string) => new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
  return `${date} · ${time(start)}${end ? ` – ${time(end)}` : ""}`;
}
/** Name of weekday 0 (Sunday) to 6. */
export function weekdayName(weekday: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 1 + weekday)));
}
export const dayOf = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));

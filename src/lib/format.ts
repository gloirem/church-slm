import type { Locale } from "@/i18n/config";

export type CurrencyCode = "USD" | "CDF";

/** Day-first formats in both languages (doc 03, section 7). */
const INTL_LOCALE: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

// Assumption pending finance confirmation: CDF is shown without decimals.
const FRACTION_DIGITS: Record<CurrencyCode, number> = { USD: 2, CDF: 0 };

const NBSP = "\u00a0";

export function formatNumber(value: number, locale: Locale, fractionDigits?: number): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/**
 * Always prints the ISO code, never a bare symbol:
 * "1 250,00 USD" in French, "USD 1,250.00" in English.
 */
export function formatMoney(amount: number, currency: CurrencyCode, locale: Locale): string {
  const digits = formatNumber(amount, locale, FRACTION_DIGITS[currency]);
  return locale === "fr" ? `${digits}${NBSP}${currency}` : `${currency}${NBSP}${digits}`;
}

function toDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

/** "samedi 19 décembre 2026" / "Saturday 19 December 2026". */
export function formatLongDate(value: Date | string, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  })
    .format(toDate(value))
    .replace(",", "");
}

/** "19/12/2026" in both languages: day first, never month first. */
export function formatShortDate(value: Date | string, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).format(toDate(value));
}

/** Formats a 24-hour "HH:MM" clock time: "14 h 30" / "14:30". */
export function formatClockTime(time: string, locale: Locale): string {
  const [hours = "", minutes = ""] = time.split(":");
  const hh = hours.padStart(2, "0");
  const mm = minutes.padStart(2, "0");
  return locale === "fr" ? `${hh}${NBSP}h${NBSP}${mm}` : `${hh}:${mm}`;
}

/** Time of day of an instant in the church's time zone. */
export function formatTime(value: Date | string, locale: Locale, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(toDate(value));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return formatClockTime(`${part("hour")}:${part("minute")}`, locale);
}

/** Weekday name for 0 = Sunday … 6 = Saturday. */
export function formatWeekday(weekday: number, locale: Locale): string {
  // 4 January 1970 was a Sunday.
  const reference = new Date(Date.UTC(1970, 0, 4 + weekday));
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: "long", timeZone: "UTC" }).format(reference);
}

/** Célébrations: birthdays, wedding and baptism anniversaries (database function `upcoming_celebrations`). */

export const CELEBRATION_KINDS = ["birthday", "wedding", "baptism"] as const;
export type CelebrationKind = (typeof CELEBRATION_KINDS)[number];

export const CELEBRATION_PERIODS = [0, 7, 30, 90, 365] as const;
export type CelebrationPeriod = (typeof CELEBRATION_PERIODS)[number];

/** Children under this age get the Sunday-school wording. */
export const CHILD_AGE = 13;

export interface Celebration {
  kind: CelebrationKind;
  person_id: string;
  member_id: string | null;
  first_name: string;
  last_name: string;
  partner_name: string | null;
  phone: string | null;
  occurs_on: string;
  years: number;
  partner_phone?: string | null;
  /** The day the wish was sent, when it was. */
  sent_on?: string | null;
}

export function celebrationPeriod(value: string | undefined): CelebrationPeriod {
  const number = Number(value);
  return (CELEBRATION_PERIODS as readonly number[]).includes(number) && value !== undefined && value !== "" ? (number as CelebrationPeriod) : 30;
}

export function celebrationKind(value: string | undefined): CelebrationKind | null {
  return (CELEBRATION_KINDS as readonly string[]).includes(value ?? "") ? (value as CelebrationKind) : null;
}

/** Days from `today` to `date`, both "YYYY-MM-DD". */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Today's date in a time zone, as "YYYY-MM-DD". */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * The number to put in a WhatsApp link: digits only, with the country code.
 * A local number (0 then 9 digits, or 9 digits) gets `countryCode`.
 * Returns null when the phone cannot be a WhatsApp number.
 */
export function whatsappNumber(phone: string | null | undefined, countryCode = "243"): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (!trimmed.startsWith("+")) {
    if (digits.length === 10 && digits.startsWith("0")) digits = countryCode + digits.slice(1);
    else if (digits.length === 9) digits = countryCode + digits;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** A link that opens WhatsApp with the message ready; nothing is sent until the person presses send. */
export function whatsappLink(phone: string | null | undefined, message: string, countryCode = "243"): string | null {
  const number = whatsappNumber(phone, countryCode);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}

/** Who can receive the wish: the person, and for a wedding the husband or the wife. Two identical numbers count once. */
export function wishContacts(row: Pick<Celebration, "first_name" | "last_name" | "phone" | "partner_name" | "partner_phone" | "kind">): { label: string; phone: string }[] {
  const list = row.phone ? [{ label: `${row.first_name} ${row.last_name}`, phone: row.phone }] : [];
  if (row.kind === "wedding" && row.partner_phone && whatsappNumber(row.partner_phone) !== whatsappNumber(row.phone)) list.push({ label: row.partner_name ?? row.partner_phone, phone: row.partner_phone });
  return list;
}

/** Which message wording a celebration takes. */
export function messageKey(celebration: Pick<Celebration, "kind" | "years">): "birthday" | "child" | "wedding" | "baptism" {
  if (celebration.kind === "birthday") return celebration.years < CHILD_AGE ? "child" : "birthday";
  return celebration.kind;
}

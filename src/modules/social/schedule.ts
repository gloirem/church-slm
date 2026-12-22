import manual from "./manual.json";
import { HEADINGS, type Heading } from "./model";

/** Dates and sums of the social department; its written rules come from the church's own tool (`manual.json`). */
export const MANUAL = manual;
export const REPORT_TEXTS = ["mot", "equipe", "temoins", "diff", "persp"] as const;
/** What a request also records, by kind. */
export const CASE_DETAILS: Record<string, readonly string[]> = {
  bereavement: ["deceased", "link", "died_on", "programme"],
  medical: ["provider", "care", "quote", "quote_currency"],
  prisoner: ["facility"],
};
export const DETAIL_KEYS = Object.values(CASE_DETAILS).flat();
export const DETAIL_LABELS: Record<string, string> = {
  deceased: "Nom du défunt",
  link: "Lien avec l’Église",
  died_on: "Date du décès",
  programme: "Veillée, culte, inhumation",
  provider: "Prestataire (hôpital, pharmacie)",
  care: "Soins demandés",
  quote: "Montant du devis",
  quote_currency: "Devise du devis",
  facility: "Établissement pénitentiaire",
};
export const LINKS: Record<string, string> = { member: "Membre", spouse: "Conjoint ou enfant d’un membre", parent: "Père ou mère d’un membre", other: "Autre proche" };

export interface Recurring { id: string; label: string; heading: string; currency: string; amount: number; months: number[]; day: number; beneficiary_ids: string[] }
export interface Occurrence { need: Recurring; on: string }

export const pad = (value: number) => String(value).padStart(2, "0");
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
export const monday = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
export const lastDay = (month: string) => addDays(`${shiftMonth(month, 1)}-01`, -1);
export function shiftMonth(month: string, count: number): string {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1 + count, 1)).toISOString().slice(0, 7);
}

/** Every due date of the year's recurring needs, in order. */
export function occurrences(year: number, needs: Recurring[]): Occurrence[] {
  return needs.flatMap((need) => need.months.map((month) => ({ need, on: `${year}-${pad(month)}-${pad(need.day)}` }))).sort((a, b) => a.on.localeCompare(b.on) || a.need.label.localeCompare(b.need.label));
}

const inUsd = (amount: number, currency: string, rate: number) => (currency === "USD" ? amount : amount / rate);

/** The year's budget by heading: what is scheduled, and what is spent only when a need arises. */
export function budgetByHeading(needs: Recurring[], envelopes: Partial<Record<string, number>>, rate: number): Record<Heading, { scheduled: number; onNeed: number }> {
  return Object.fromEntries(
    HEADINGS.map((heading) => [
      heading,
      {
        scheduled: needs.filter((need) => need.heading === heading).reduce((sum, need) => sum + inUsd(Number(need.amount) * need.months.length, need.currency, rate), 0),
        onNeed: Number(envelopes[heading] ?? 0),
      },
    ]),
  ) as Record<Heading, { scheduled: number; onNeed: number }>;
}

/** When a step of the written procedure is due; null when it has no delay. */
export function stepDue(openedOn: string, priority: string, days: number | string | null): string | null {
  if (days === null) return null;
  const count = days === "prio" ? (priority === "P1" ? 1 : 3) : days === "prio7" ? (priority === "P1" ? 1 : 7) : Number(days);
  return addDays(openedOn, count);
}

export interface SocialEvent { on: string; kind: string; label: string; href?: string; tone: "due" | "visit" | "yearly" }

/** The department's fixed dates of a month: the yearly programme, the first Sunday's offering, the team meeting, the statement. */
export function monthlyDates(month: string): SocialEvent[] {
  const first = `${month}-01`;
  const sunday = addDays(first, (7 - new Date(`${first}T12:00:00Z`).getUTCDay()) % 7);
  const yearly = (MANUAL.yearly as Record<string, string>)[String(Number(month.slice(5)))];
  return [
    ...(yearly ? [{ on: first, kind: "Programme de l’année", label: yearly, tone: "yearly" as const }] : []),
    { on: sunday, kind: "Offrande", label: "Offrande sociale mensuelle", tone: "yearly" },
    { on: addDays(sunday, 6), kind: "Réunion", label: "Réunion mensuelle de l’équipe et audit du registre des bénéficiaires", tone: "yearly" },
    { on: lastDay(month), kind: "État mensuel", label: "État mensuel du fonds social (Formulaire 12)", tone: "yearly" },
  ];
}

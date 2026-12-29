import { HEADINGS, headingFor, type Heading } from "./model";

/** Sums of the social fund, by the same rules as the church's own tool. */

export interface PaidAid {
  id: string;
  kind: string;
  heading: string;
  currency: string | null;
  amount: number | null;
  status: string;
  paid_on: string | null;
  beneficiary_id: string | null;
  description: string;
}

const PAID = ["paid", "countersigned"];
export const isPaid = (aid: { status: string }) => PAID.includes(aid.status);
export const inPeriod = (day: string | null, period: string) => Boolean(day && day.startsWith(period));
export const inUsd = (amount: number, currency: string | null, rate: number) => (currency === "CDF" ? amount / rate : amount);

/** What a payment still lacks to be traced: who was helped, and what for. */
export function missingOn(aid: Pick<PaidAid, "beneficiary_id" | "description">): ("beneficiary" | "description")[] {
  return [...(aid.beneficiary_id ? [] : ["beneficiary" as const]), ...(aid.description.trim().length < 10 ? ["description" as const] : [])];
}

export interface HeadingRow {
  heading: Heading;
  usd: number;
  count: number;
  average: number;
  requests: number;
  share: number;
}

/** Payments of a period by heading, the strongest demand first, with the requests received on each. */
export function headingShares(aids: PaidAid[], cases: { id: string; type: string; opened_on: string }[], headingOfCase: Map<string, string>, period: string, rate: number): { rows: HeadingRow[]; total: number; count: number } {
  const paid = aids.filter((aid) => aid.kind === "cash" && isPaid(aid) && inPeriod(aid.paid_on, period));
  const asked = cases.filter((row) => inPeriod(row.opened_on, period));
  const total = paid.reduce((sum, aid) => sum + inUsd(Number(aid.amount), aid.currency, rate), 0);
  const rows = HEADINGS.map((heading) => {
    const list = paid.filter((aid) => aid.heading === heading);
    const usd = list.reduce((sum, aid) => sum + inUsd(Number(aid.amount), aid.currency, rate), 0);
    return { heading, usd, count: list.length, average: list.length ? usd / list.length : 0, requests: asked.filter((row) => (headingOfCase.get(row.id) ?? headingFor(row.type)) === heading).length, share: total ? Math.round((usd / total) * 100) : 0 };
  })
    .filter((row) => row.usd > 0 || row.requests > 0)
    .sort((a, b) => b.usd - a.usd || b.requests - a.requests);
  return { rows, total, count: paid.length };
}

/** Registered people who never received money or goods. */
export function neverHelped<T extends { id: string; archived_at: string | null }>(people: T[], aids: { beneficiary_id: string | null; status: string }[], deliveries: { beneficiary_id: string | null; direction: string }[]): T[] {
  const helped = new Set([...aids.filter(isPaid).map((aid) => aid.beneficiary_id), ...deliveries.filter((move) => move.direction === "out").map((move) => move.beneficiary_id)]);
  return people.filter((person) => !person.archived_at && !helped.has(person.id));
}

export type RegisterFilter = "all" | "in" | "out" | "pending" | "fill";
export const REGISTER_FILTERS: readonly RegisterFilter[] = ["all", "in", "out", "pending", "fill"];
export interface RegisterLine {
  id: string;
  on: string;
  direction: "in" | "out";
  currency: string;
  amount: number;
  /** Waiting for a leader: an income to validate, a payment to countersign. */
  pending: boolean;
  incomplete: boolean;
}
export function filterRegister<T extends RegisterLine>(lines: T[], filter: RegisterFilter, period: string): T[] {
  return lines
    .filter((line) => (filter === "pending" || filter === "fill" ? true : line.on.startsWith(period)))
    .filter((line) => (filter === "in" ? line.direction === "in" : filter === "out" ? line.direction === "out" : filter === "pending" ? line.pending : filter === "fill" ? line.incomplete : true))
    .sort((a, b) => b.on.localeCompare(a.on));
}

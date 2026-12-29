/** The leadership's dashboard: figures and explanations worked out by the rules of the church's own file. No I/O here. */
import { ENVELOPES, plannedMonth, plannedYear, SPREAD_AS, treasury, type Book, type PlanSource, type Report } from "@/modules/finance/book";
import { BUDGET_INCOME } from "@/modules/finance/model";

export interface DirectionFigures {
  tithes: { usd: number; cdf: number }[];
  social_months: number[];
  social_waiting: number;
  cases_open: number | null;
  beneficiaries: number | null;
}
export interface MonthRow {
  income: number;
  expense: number;
  tithe: number;
  titheUsd: number;
  titheCdf: number;
  titheBudget: number;
}
export interface BudgetBar {
  key: string;
  planned: number;
  actual: number;
}
export interface YearView {
  year: number;
  /** Months begun: 12 for a past year, 0 for one to come. */
  lived: number;
  current: boolean;
  months: MonthRow[];
  income: number;
  expense: number;
  /** Zero when nothing but projects is budgeted. */
  plannedIn: number;
  plannedOut: number;
  /** What counts against the budget: gifts to unbudgeted projects do not. */
  usedIn: number;
  usedOut: number;
  hasBudget: boolean;
  headings: BudgetBar[];
  contributions: BudgetBar[];
  unassigned: number;
  /** Money held at the end of each month begun, in dollars. */
  balances: number[];
}

const total = (rows: number[]) => rows.reduce((sum, value) => sum + value, 0);
const CONTRIBUTION: Record<string, string> = { ...SPREAD_AS, "Autre recette": "Autre contribution" };

export function yearView(year: number, today: string, book: Book, report: Report, source: PlanSource, tithes: DirectionFigures["tithes"]): YearView {
  const current = today.startsWith(String(year));
  const lived = current ? Number(today.slice(5, 7)) : String(year) < today.slice(0, 4) ? 12 : 0;
  const months = Array.from({ length: 12 }, (_, index): MonthRow => {
    const cells = book.cells.filter((cell) => cell.month === `${year}-${String(index + 1).padStart(2, "0")}`);
    const sum = (keep: (cell: Book["cells"][number]) => boolean) => total(cells.filter(keep).map((cell) => Number(cell.usd)));
    return {
      income: sum((cell) => cell.direction === "in"),
      expense: sum((cell) => cell.direction === "out"),
      tithe: sum((cell) => cell.direction === "in" && cell.category === "Dîme"),
      titheUsd: Number(tithes[index]?.usd ?? 0),
      titheCdf: Number(tithes[index]?.cdf ?? 0),
      titheBudget: plannedMonth(source, year, "in", "Dîme", index + 1),
    };
  });
  const { plan } = report;
  const spent = (key: string) => total(book.cells.filter((cell) => cell.direction === "out" && cell.key === key).map((cell) => Number(cell.usd)));
  const headings: BudgetBar[] = [
    { key: "rec", planned: plan.recurring, actual: spent("rec") },
    ...ENVELOPES.map((key) => ({ key, planned: plannedYear(source, year, "out", key), actual: spent(key) })),
    { key: "act", planned: plan.activity, actual: spent("act") },
    { key: "project", planned: plan.project, actual: spent("project") },
  ];
  const contributions = BUDGET_INCOME.map((key) => ({
    key,
    planned: plannedYear(source, year, "in", key),
    actual: total(book.cells.filter((cell) => cell.direction === "in" && !cell.project && (CONTRIBUTION[cell.category] ?? cell.category) === key).map((cell) => Number(cell.usd))),
  }));
  const hasBudget = contributions.some((row) => row.planned > 0) || headings.some((row) => row.key !== "project" && row.planned > 0);
  const income = total(months.map((month) => month.income));
  const expense = total(months.map((month) => month.expense));
  // Counted back from the money held now, so the last point is the real balance.
  const balances: number[] = [];
  let held = treasury(book, source.rate).after - income + expense;
  for (const month of months.slice(0, lived)) balances.push((held += month.income - month.expense));
  return {
    year, lived, current, months, income, expense, hasBudget, headings, contributions, balances,
    plannedIn: hasBudget ? plan.totalIn : 0,
    plannedOut: hasBudget ? plan.totalOut : 0,
    usedIn: income - report.outside,
    usedOut: expense,
    unassigned: spent("oth"),
  };
}

export interface TitheView {
  values: number[];
  total: number;
  budget: number;
  average: number;
  best: number;
  /** The month under way, whose figure is not final; -1 in another year. */
  running: number;
  /** The trend of the full months, carried six months further. */
  trend: { slope: number; base: number; spread: number; first: number; months: { index: number; value: number }[]; sum: number } | null;
}
/** Tithes against their own average, and where the last full months lead (least squares). */
export function titheView(view: Pick<YearView, "months" | "current" | "lived">): TitheView {
  const values = view.months.map((month) => month.tithe);
  const running = view.current ? view.lived - 1 : -1;
  const done = view.current ? values.slice(0, running) : values;
  const average = done.length > 0 ? total(done) / done.length : 0;
  const points = values.map((value, index) => [index, value] as const).filter(([index, value]) => value > 0 && (running < 0 || index < running));
  let trend: TitheView["trend"] = null;
  if (points.length >= 3) {
    const n = points.length;
    const sx = total(points.map(([x]) => x));
    const sy = total(points.map(([, y]) => y));
    const slope = (n * total(points.map(([x, y]) => x * y)) - sx * sy) / (n * total(points.map(([x]) => x * x)) - sx * sx);
    const base = (sy - slope * sx) / n;
    const spread = Math.sqrt(total(points.map(([x, y]) => (y - (slope * x + base)) ** 2)) / Math.max(1, n - 2));
    const start = running >= 0 ? running : 12;
    const months = Array.from({ length: 6 }, (_, step) => ({ index: start + step, value: Math.max(0, slope * (start + step) + base) }));
    trend = { slope, base, spread, first: points[0][0], months, sum: total(months.map((month) => month.value)) };
  }
  return { values, total: total(values), budget: total(view.months.map((month) => month.titheBudget)), average, best: values.indexOf(Math.max(...values)), running, trend };
}

export interface SocialView {
  fund: number | null;
  spent: number;
  budget: number | null;
  open: number | null;
  helped: number | null;
}
export interface WaitingRequest {
  reference: string;
  usd: number;
  asked_on: string;
}
export type NoteTone = "plain" | "watch" | "alert";
export type Note = { tone: NoteTone } & (
  | { key: "totals"; income: number; expense: number; result: number; percentIn: number | null; percentOut: number | null; plannedIn: number; plannedOut: number }
  | { key: "fast"; used: number; lived: number }
  | { key: "peaks"; bestIn: number; bestInUsd: number; topOut: number; topOutUsd: number }
  | { key: "negative"; months: number[] }
  | { key: "lastMonth"; month: number; percent: number }
  | { key: "nothing"; plannedIn: number; plannedOut: number }
  | { key: "over" | "near" | "unbudgeted"; rows: BudgetBar[] }
  | { key: "unassigned"; usd: number }
  | { key: "noBudget" }
  | { key: "social"; social: SocialView }
  | { key: "socialGap"; social: number; finance: number; envelope: number; recurring: number; items: string[] }
  | { key: "socialNegative" }
  | { key: "requests"; count: number; usd: number; oldest: string; days: number }
  | { key: "rate"; rate: number }
);

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000));

/** The remarks written under the figures, in the order the church's file gives them. */
export function explain(view: YearView, social: SocialView | null, financeSocial: { envelope: number; recurring: number; items: string[] }, requests: WaitingRequest[], rate: number, today: string): Note[] {
  const notes: Note[] = [];
  const result = view.income - view.expense;
  if (view.income || view.expense) {
    notes.push({ tone: "plain", key: "totals", income: view.income, expense: view.expense, result, percentIn: share(view.usedIn, view.plannedIn), percentOut: share(view.usedOut, view.plannedOut), plannedIn: view.plannedIn, plannedOut: view.plannedOut });
    if (view.current && view.plannedOut && view.lived < 12 && view.usedOut / view.plannedOut > (view.lived / 12) * 1.1) notes.push({ tone: "watch", key: "fast", used: Math.round((view.usedOut / view.plannedOut) * 100), lived: Math.round((view.lived / 12) * 100) });
    const active = view.months.slice(0, view.lived).map((month, index) => ({ index, ...month })).filter((month) => month.income || month.expense);
    if (active.length > 1) {
      const bestIn = active.reduce((a, b) => (b.income > a.income ? b : a));
      const topOut = active.reduce((a, b) => (b.expense > a.expense ? b : a));
      notes.push({ tone: "plain", key: "peaks", bestIn: bestIn.index, bestInUsd: bestIn.income, topOut: topOut.index, topOutUsd: topOut.expense });
      const negative = active.filter((month) => month.expense > month.income).map((month) => month.index);
      if (negative.length > 0) notes.push({ tone: negative.length > active.length / 2 ? "watch" : "plain", key: "negative", months: negative });
    }
    const last = view.current ? view.lived - 2 : 11;
    if (last >= 1 && view.months[last].income && view.months[last - 1].income) {
      const change = ((view.months[last].income - view.months[last - 1].income) / view.months[last - 1].income) * 100;
      notes.push({ tone: Math.abs(change) >= 25 ? "watch" : "plain", key: "lastMonth", month: last, percent: Math.round(change) });
    }
  } else notes.push({ tone: "plain", key: "nothing", plannedIn: view.plannedIn, plannedOut: view.plannedOut });
  const over = view.headings.filter((row) => row.planned && row.actual > row.planned);
  const near = view.headings.filter((row) => row.planned && row.actual <= row.planned && row.actual >= 0.9 * row.planned);
  const unbudgeted = view.headings.filter((row) => !row.planned && row.actual > 0);
  if (over.length > 0) notes.push({ tone: "alert", key: "over", rows: over });
  if (near.length > 0) notes.push({ tone: "watch", key: "near", rows: near });
  if (unbudgeted.length > 0 && view.plannedOut) notes.push({ tone: "watch", key: "unbudgeted", rows: unbudgeted });
  if (view.unassigned > 0) notes.push({ tone: view.plannedOut ? "watch" : "plain", key: "unassigned", usd: view.unassigned });
  if (!view.plannedIn && !view.plannedOut) notes.push({ tone: "watch", key: "noBudget" });
  if (social) {
    notes.push({ tone: "plain", key: "social", social });
    const finance = financeSocial.envelope + financeSocial.recurring;
    if (social.budget !== null && finance && Math.abs(social.budget - finance) >= 1) notes.push({ tone: "watch", key: "socialGap", social: social.budget, finance, ...financeSocial });
    if (social.fund !== null && social.fund < 0) notes.push({ tone: "alert", key: "socialNegative" });
  }
  if (requests.length > 0) {
    const oldest = requests.reduce((a, b) => (b.asked_on < a.asked_on ? b : a));
    const days = daysBetween(oldest.asked_on, today);
    notes.push({ tone: days > 7 ? "watch" : "plain", key: "requests", count: requests.length, usd: total(requests.map((row) => row.usd)), oldest: oldest.reference, days });
  }
  if (rate > 0) notes.push({ tone: "plain", key: "rate", rate });
  return notes;
}

/** A bar's colour says how close the budget is: 90 % and over in gold, beyond it in red. */
export const barTone = (row: BudgetBar): "ok" | "near" | "over" => (!row.planned ? "ok" : row.actual > row.planned ? "over" : row.actual >= 0.9 * row.planned ? "near" : "ok");

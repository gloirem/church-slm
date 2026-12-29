/** Budget, report and forecast worked out from the books of a period. No database access here. */
import { BUDGET_EXPENSE, BUDGET_INCOME, occurrences, TITHE_OF_TITHES } from "./model";

export interface Cell {
  month: string;
  direction: "in" | "out";
  /** Income: the category. Expense: `project`, `act`, `rec`, a heading, or `oth`. */
  key: string;
  rubric: string | null;
  category: string;
  project: string | null;
  account: string;
  usd: number;
}
export interface OpenExpense {
  id: string;
  entry_date: string;
  key: string;
  category: string;
  rubric: string | null;
  note: string | null;
  currency: string;
  amount: number;
  account_id: string;
  usd: number;
}
export interface Book {
  allowed: boolean;
  rate: number | null;
  cells: Cell[];
  days: { on: string; income: number; expense: number }[];
  tops: { key: string; label: string; usd: number }[];
  largest: { entry_date: string; category: string; rubric: string | null; note: string | null; currency: string; amount: number; usd: number }[];
  unexplained: OpenExpense[];
  explained: { id: string; entry_date: string; rubric: string | null; explanation: string; currency: string; amount: number; usd: number }[];
  items: Record<string, number>;
  committed: { kind: string; activity: string | null; usd: number }[];
  balances: { account: string; currency: string; before: number; after: number }[];
  line: { on: string; usd: number }[];
}

export interface BudgetLine {
  year: number;
  direction: "in" | "out";
  key: string;
  amount: number;
  months: number[] | null;
}
export interface PlanItem {
  id: string;
  label: string;
  account_id: string;
  rubric: string;
  expense_kind: string;
  currency: string;
  amount: number;
  frequency: string;
  starts_on: string;
  active: boolean;
  yearly_change: Record<string, number>;
}
export interface PlanActivity {
  id: string;
  title: string;
  starts_on: string;
  expense: number;
  income: number;
}
export interface PlanProject {
  id: string;
  name: string;
  target: number;
  currency: string;
  starts_on: string | null;
  ends_on: string | null;
}
/** Share of the year of each month, January first, by `direction|key`. */
export type Trend = Map<string, number[]>;
export interface PlanSource {
  lines: BudgetLine[];
  items: PlanItem[];
  activities: PlanActivity[];
  projects: PlanProject[];
  /** The trend that spreads each year's amounts when nobody typed the months. */
  trends: Map<number, Trend>;
  rate: number;
  today: string;
}

const cents = (value: number) => Math.round(value * 100) / 100;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const dayCount = (from: string, to: string) => Math.round((time(to) - time(from)) / 86400000) + 1;
const pad = (n: number) => String(n).padStart(2, "0");
export const plusDays = (iso: string, days: number) => new Date(time(iso) + days * 86400000).toISOString().slice(0, 10);
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
export const monthEnd = (month: string) => `${month}-${pad(lastDay(month))}`;
/** Every month a period touches, as YYYY-MM. */
export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7)); `${y}-${pad(m)}` <= to.slice(0, 7); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) months.push(`${y}-${pad(m)}`);
  return months;
}

/** Headings budgeted as envelopes: all but fixed charges, which come from the scheduled costs. */
export const ENVELOPES = ["dimes", ...BUDGET_EXPENSE] as const;

/** The year whose months give the trend: the last one before `year` that has entries, else the year itself. */
export function trendYear(year: number, first: number | null, last: number | null): number | null {
  if (first === null || last === null) return null;
  const before = Math.min(year - 1, last);
  return before >= first ? before : last >= year && first <= year ? year : null;
}
export const SPREAD_AS: Record<string, string> = { "Offrande spéciale construction": "Construction", "Offrande spéciale": "Autre contribution", Don: "Autre contribution" };
/** How a year's receipts and expenses fell over its months. Months not lived yet take the average of the others. */
export function trendOf(cells: Cell[], year: number, today: string): Trend {
  const sums = new Map<string, number[]>();
  for (const cell of cells) {
    if (!cell.month.startsWith(String(year)) || (cell.direction === "in" && cell.project)) continue;
    const key = cell.direction === "in" ? `in|${SPREAD_AS[cell.category] ?? cell.category}` : `out|${cell.rubric ?? "autres"}`;
    const row = sums.get(key) ?? Array<number>(12).fill(0);
    row[Number(cell.month.slice(5, 7)) - 1] += Number(cell.usd);
    sums.set(key, row);
  }
  const passed = today.slice(0, 4) === String(year) ? Number(today.slice(5, 7)) - 1 : 0;
  const trend: Trend = new Map();
  for (const [key, row] of sums) {
    if (passed > 0) {
      const average = row.slice(0, passed).reduce((sum, value) => sum + value, 0) / passed;
      for (let i = passed; i < 12; i += 1) row[i] = average;
    }
    const total = row.reduce((sum, value) => sum + value, 0);
    if (total > 0) trend.set(key, row.map((value) => value / total));
  }
  return trend;
}

const budgetLine = (source: PlanSource, year: number, direction: "in" | "out", key: string) => source.lines.find((line) => line.year === year && line.direction === direction && line.key === key);
const ofYear = (source: PlanSource, year: number) => source.activities.filter((activity) => activity.starts_on.startsWith(String(year)));
const total = (rows: number[]) => rows.reduce((sum, value) => sum + value, 0);

/**
 * What a year's budget gives a line. The contributions expected from activities
 * add to "Autre contribution"; what activities cost is taken out of the special
 * programmes, since they have a line of their own; the tithe of tithes is worked out.
 */
export function plannedYear(source: PlanSource, year: number, direction: "in" | "out", key: string): number {
  if (direction === "out" && key === "dimes") return cents(TITHE_OF_TITHES * (plannedYear(source, year, "in", "Dîme") + plannedYear(source, year, "in", "Offrande")));
  const amount = budgetLine(source, year, direction, key)?.amount ?? 0;
  if (direction === "in" && key === "Autre contribution") return cents(amount + total(ofYear(source, year).map((activity) => activity.income)));
  if (direction === "out" && key === "prog") return Math.max(0, cents(amount - total(ofYear(source, year).map((activity) => activity.expense))));
  return amount;
}
/** Share of the year that falls in a month (1 to 12). */
export function monthShare(source: PlanSource, year: number, direction: "in" | "out", key: string, month: number): number {
  const typed = budgetLine(source, year, direction, key)?.months;
  if (typed && total(typed) > 0) return typed[month - 1] / total(typed);
  return source.trends.get(year)?.get(`${direction}|${key}`)?.[month - 1] ?? 1 / 12;
}
export function plannedMonth(source: PlanSource, year: number, direction: "in" | "out", key: string, month: number): number {
  if (direction === "out" && key === "dimes") return TITHE_OF_TITHES * (plannedMonth(source, year, "in", "Dîme", month) + plannedMonth(source, year, "in", "Offrande", month));
  return plannedYear(source, year, direction, key) * monthShare(source, year, direction, key, month);
}

/** A scheduled cost for one of its dates, with the change planned for that year. */
export const itemAmount = (item: Pick<PlanItem, "amount" | "yearly_change">, year: number | string) => cents(item.amount * (1 + (Number(item.yearly_change[String(year)]) || 0) / 100));
const inUsd = (source: PlanSource, amount: number, currency: string) => (currency === "USD" ? amount : source.rate > 0 ? amount / source.rate : 0);

/** The part of a project's target that falls in a period, day by day. */
export function projectShare(source: PlanSource, project: PlanProject, from: string, to: string): number {
  const start = project.starts_on ?? source.today;
  const end = project.ends_on && project.ends_on >= start ? project.ends_on : `${start.slice(0, 4)}-12-31`;
  const first = from > start ? from : start;
  const last = to < end ? to : end;
  return last < first ? 0 : (inUsd(source, project.target, project.currency) * dayCount(first, last)) / dayCount(start, end);
}

export interface Plan {
  income: Record<string, number>;
  envelopes: Record<string, number>;
  projects: Record<string, number>;
  items: { item: PlanItem; count: number; planned: number; usd: number }[];
  activities: (PlanActivity & { usd: number })[];
  recurring: number;
  activity: number;
  project: number;
  totalIn: number;
  totalOut: number;
}
/** The budget of any period. A month begun or cut short counts for its days. */
export function planFor(source: PlanSource, from: string, to: string): Plan {
  const income: Record<string, number> = Object.fromEntries(BUDGET_INCOME.map((key) => [key, 0]));
  const envelopes: Record<string, number> = Object.fromEntries(ENVELOPES.map((key) => [key, 0]));
  const activities: Plan["activities"] = [];
  for (const month of to < from ? [] : monthsBetween(from, to)) {
    const year = Number(month.slice(0, 4));
    const number = Number(month.slice(5, 7));
    const first = `${month}-01` < from ? from : `${month}-01`;
    const last = monthEnd(month) > to ? to : monthEnd(month);
    const part = dayCount(first, last) / lastDay(month);
    for (const key of BUDGET_INCOME) income[key] += plannedMonth(source, year, "in", key, number) * part;
    for (const key of ENVELOPES) envelopes[key] += plannedMonth(source, year, "out", key, number) * part;
    for (const activity of source.activities) if (activity.starts_on.startsWith(month)) activities.push({ ...activity, usd: activity.expense * part });
  }
  const items = source.items
    .filter((item) => item.active)
    .map((item) => {
      const dates = occurrences(item, from, to);
      const planned = total(dates.map((date) => itemAmount(item, date.slice(0, 4))));
      return { item, count: dates.length, planned, usd: inUsd(source, planned, item.currency) };
    });
  const projects = Object.fromEntries(source.projects.map((project) => [project.id, projectShare(source, project, from, to)]));
  const recurring = total(items.map((row) => row.usd));
  const activity = total(activities.map((row) => row.usd));
  const project = total(Object.values(projects));
  return { income, envelopes, projects, items, activities, recurring, activity, project, totalIn: total(Object.values(income)) + project, totalOut: recurring + activity + total(Object.values(envelopes)) + project };
}

export interface ReportLine {
  group: "in" | "out";
  /** `cat:<category>`, `pj:<project>`, `proj`, `rec`, `act`, `project`, `oth` or a heading. */
  key: string;
  planned: number;
  actual: number;
  /** Positive when it is good news: more received, or less spent. */
  gap: number;
}
export interface Report {
  lines: ReportLine[];
  plan: Plan;
  hasBudget: boolean;
  plannedIn: number;
  actualIn: number;
  plannedOut: number;
  actualOut: number;
  /** Money given to projects that the budget does not hold. */
  outside: number;
}
/** The books against the budget, line by line. */
export function reportFor(book: Pick<Book, "cells">, plan: Plan): Report {
  const income: Record<string, number> = Object.fromEntries(BUDGET_INCOME.map((key) => [key, 0]));
  const byProject: Record<string, number> = {};
  const spent: Record<string, number> = {};
  let outside = 0;
  for (const cell of book.cells) {
    const usd = Number(cell.usd);
    if (cell.direction === "out") spent[cell.key] = (spent[cell.key] ?? 0) + usd;
    else if (!cell.project) income[cell.category] = (income[cell.category] ?? 0) + usd;
    else if ((plan.projects[cell.project] ?? 0) > 0.005) byProject[cell.project] = (byProject[cell.project] ?? 0) + usd;
    else outside += usd;
  }
  const lines: ReportLine[] = [];
  const add = (group: "in" | "out", key: string, planned: number, actual: number) => lines.push({ group, key, planned, actual, gap: group === "in" ? actual - planned : planned - actual });
  for (const [key, actual] of Object.entries(income)) if (plan.income[key] || actual) add("in", `cat:${key}`, plan.income[key] ?? 0, actual);
  for (const [key, planned] of Object.entries(plan.projects)) if (planned > 0.005) add("in", `pj:${key}`, planned, byProject[key] ?? 0);
  if (outside) add("in", "proj", 0, outside);
  const out: [string, number][] = [["rec", plan.recurring], ...ENVELOPES.map((key): [string, number] => [key, plan.envelopes[key]]), ["act", plan.activity], ["project", plan.project], ["oth", 0]];
  for (const [key, planned] of out) if (planned > 0.005 || (spent[key] ?? 0) > (key === "oth" ? 0.5 : 0.005)) add("out", key, planned, spent[key] ?? 0);
  const sum = (group: "in" | "out", field: "planned" | "actual") => total(lines.filter((line) => line.group === group).map((line) => line[field]));
  const plannedIn = sum("in", "planned");
  const plannedOut = sum("out", "planned");
  return { lines, plan, hasBudget: plannedIn + plannedOut - 2 * plan.project > 0.5, plannedIn, plannedOut, actualIn: sum("in", "actual"), actualOut: sum("out", "actual"), outside };
}

export interface Why {
  kind: "outsideProject" | "unplannedIn" | "onTarget" | "above" | "below" | "unplannedOut" | "onBudget" | "over" | "saved";
  percent: number;
  amount: number;
  best: { month: string; usd: number } | null;
  tops: { label: string; usd: number }[];
  unexplained: { count: number; usd: number } | null;
}
/** What explains a line: how far from the budget, the best month, the main items, what has no justification. */
export function whyLine(line: ReportLine, book: Book, from: string, to: string): Why {
  const ratio = line.planned ? line.actual / line.planned : 0;
  const near = line.planned > 0 && Math.abs(ratio - 1) < 0.05;
  const kind: Why["kind"] = line.group === "in" ? (!line.planned ? (line.key === "proj" ? "outsideProject" : "unplannedIn") : near ? "onTarget" : ratio > 1 ? "above" : "below") : !line.planned ? "unplannedOut" : near ? "onBudget" : ratio > 1 ? "over" : "saved";
  let best: Why["best"] = null;
  if (line.group === "in" && line.key.startsWith("cat:") && monthsBetween(from, to).length > 1) {
    const months = new Map<string, number>();
    for (const cell of book.cells) if (cell.direction === "in" && !cell.project && cell.category === line.key.slice(4)) months.set(cell.month, (months.get(cell.month) ?? 0) + Number(cell.usd));
    const [first] = [...months].sort((a, b) => b[1] - a[1]);
    if (first && first[1] > 0) best = { month: first[0], usd: first[1] };
  }
  const open = line.group === "out" ? book.unexplained.filter((row) => row.key === line.key) : [];
  return {
    kind,
    percent: Math.round((kind === "over" ? ratio - 1 : ratio) * 100),
    amount: Math.abs(line.gap),
    best,
    tops: line.group === "out" && line.actual > 0 ? book.tops.filter((row) => row.key === line.key).slice(0, 2) : [],
    unexplained: open.length > 0 ? { count: open.length, usd: total(open.map((row) => Number(row.usd))) } : null,
  };
}

/** Money held at both ends of the period, in dollars at today's rate. */
export function treasury(book: Pick<Book, "balances">, rate: number, account?: string) {
  const sum = (field: "before" | "after") => total(book.balances.filter((row) => !account || row.account === account).map((row) => (row.currency === "USD" ? Number(row[field]) : rate > 0 ? Number(row[field]) / rate : 0)));
  return { before: sum("before"), after: sum("after") };
}

export interface Step {
  key: string;
  value: number;
  kind: "total" | "up" | "down";
}
/** From the money held at the start to the money held at the end. */
export function cashSteps(report: Report, before: number, after: number): Step[] {
  const rows = (group: "in" | "out") => report.lines.filter((line) => line.group === group && line.actual > 0.5).sort((a, b) => b.actual - a.actual);
  const rest = after - before - (report.actualIn - report.actualOut);
  return [
    { key: "start", value: before, kind: "total" },
    ...rows("in").map((line): Step => ({ key: line.key, value: line.actual, kind: "up" })),
    ...rows("out").map((line): Step => ({ key: line.key, value: -line.actual, kind: "down" })),
    ...(Math.abs(rest) > 0.5 ? [{ key: "adjust", value: rest, kind: rest > 0 ? "up" : "down" } as Step] : []),
    { key: "end", value: after, kind: "total" },
  ];
}
/** From the planned result to the real one, the widest gaps first. */
export function gapSteps(report: Report): Step[] {
  return [
    { key: "planned", value: report.plannedIn - report.plannedOut, kind: "total" },
    ...report.lines.filter((line) => Math.abs(line.gap) > 0.5).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).map((line): Step => ({ key: line.key, value: line.gap, kind: line.gap >= 0 ? "up" : "down" })),
    { key: "actual", value: report.actualIn - report.actualOut, kind: "total" },
  ];
}

export interface Forecast {
  year: number;
  realIn: number;
  realOut: number;
  restIn: number;
  restOut: number;
  budgetIn: number;
  budgetOut: number;
  hasBudget: boolean;
}
/** The end of the year: what is done, plus the budget of the days left, or the same pace when there is no budget. */
export function forecastFor(source: PlanSource, yearToDate: Pick<Book, "cells">, end: string): Forecast {
  const year = Number(end.slice(0, 4));
  const real = (direction: "in" | "out") => total(yearToDate.cells.filter((cell) => cell.direction === direction).map((cell) => Number(cell.usd)));
  const whole = planFor(source, `${year}-01-01`, `${year}-12-31`);
  const rest = planFor(source, plusDays(end, 1), `${year}-12-31`);
  const hasBudget = whole.totalIn + whole.totalOut > 0.5;
  const lived = dayCount(`${year}-01-01`, end) / dayCount(`${year}-01-01`, `${year}-12-31`);
  const realIn = real("in");
  const realOut = real("out");
  return { year, realIn, realOut, restIn: hasBudget ? rest.totalIn : (realIn / lived) * (1 - lived), restOut: hasBudget ? rest.totalOut : (realOut / lived) * (1 - lived), budgetIn: whole.totalIn, budgetOut: whole.totalOut, hasBudget };
}

/** Receipts and expenses month by month, or week by week inside a single month. */
export function seriesFor(book: Pick<Book, "days">, from: string, to: string): { from: string; to: string; income: number; expense: number }[] {
  const months = monthsBetween(from, to);
  const slots = months.length >= 2 ? months.map((month) => ({ from: `${month}-01`, to: monthEnd(month) })) : Array.from({ length: Math.ceil(dayCount(from, to) / 7) }, (_, week) => ({ from: plusDays(from, 7 * week), to: plusDays(from, 7 * week + 6) > to ? to : plusDays(from, 7 * week + 6) }));
  return slots.map((slot) => {
    const days = book.days.filter((day) => day.on >= slot.from && day.on <= slot.to);
    return { ...slot, income: total(days.map((day) => Number(day.income))), expense: total(days.map((day) => Number(day.expense))) };
  });
}

export interface KindUse {
  kind: "fixe" | "courante" | "ponctuelle";
  planned: number;
  used: number;
}
/** The year's budget by kind of expense, with what is paid and what is on its way through the signatures. */
export function budgetUse(source: PlanSource, book: Pick<Book, "cells" | "committed">, year: number): KindUse[] {
  const plan = planFor(source, `${year}-01-01`, `${year}-12-31`);
  const categories = { fixe: "Coût fixe", courante: "Dépense courante", ponctuelle: "Dépense ponctuelle" } as const;
  return (["fixe", "courante", "ponctuelle"] as const).map((kind) => ({
    kind,
    planned: kind === "ponctuelle" ? plan.activity : total(plan.items.filter((row) => row.item.expense_kind === kind).map((row) => row.usd)),
    used: total(book.cells.filter((cell) => cell.direction === "out" && cell.category === categories[kind]).map((cell) => Number(cell.usd))) + total(book.committed.filter((row) => row.kind === kind).map((row) => Number(row.usd))),
  }));
}

/** What next year's budget starts from when this one has no budget: the full months lived, brought to twelve. */
export function basisFromBooks(book: Pick<Book, "cells">, year: number, today: string): { months: number; income: Record<string, number>; envelopes: Record<string, number> } | null {
  const now = Number(today.slice(0, 4));
  if (year > now) return null;
  const months = year === now ? Number(today.slice(5, 7)) - 1 : 12;
  if (months < 1) return null;
  const until = `${year}-${pad(months)}`;
  const cells = book.cells.filter((cell) => cell.month >= `${year}-01` && cell.month <= until);
  const scaled = (keep: (cell: Cell) => boolean) => cents((total(cells.filter(keep).map((cell) => Number(cell.usd))) * 12) / months);
  return {
    months,
    income: Object.fromEntries(BUDGET_INCOME.map((key) => [key, scaled((cell) => cell.direction === "in" && !cell.project && cell.category === key)])),
    envelopes: Object.fromEntries(ENVELOPES.map((key) => [key, scaled((cell) => cell.direction === "out" && cell.key === key)])),
  };
}

export const REPORT_PERIODS = ["week", "month", "last_month", "quarter", "year", "all", "custom"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export const isReportPeriod = (value: unknown): value is ReportPeriod => typeof value === "string" && (REPORT_PERIODS as readonly string[]).includes(value);
/** First and last day of a period, whole even when it is not over. The church's week ends on Sunday. */
export function wholePeriod(period: Exclude<ReportPeriod, "custom">, today: string, first: string | null): { from: string; to: string } {
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  if (period === "week") {
    const from = plusDays(today, -((new Date(time(today)).getUTCDay() + 6) % 7));
    return { from, to: plusDays(from, 6) };
  }
  if (period === "month") return { from: `${month}-01`, to: monthEnd(month) };
  if (period === "last_month") {
    const last = plusDays(`${month}-01`, -1);
    return { from: `${last.slice(0, 7)}-01`, to: last };
  }
  if (period === "quarter") {
    const start = Math.floor((Number(month.slice(5)) - 1) / 3) * 3 + 1;
    return { from: `${year}-${pad(start)}-01`, to: monthEnd(`${year}-${pad(start + 2)}`) };
  }
  if (period === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
  return { from: first && first < today ? first : `${year}-01-01`, to: today };
}

/** Banknotes counted, largest first. */
export const BANKNOTES = { USD: [100, 50, 20, 10, 5, 2, 1], CDF: [20000, 10000, 5000, 1000, 500, 200, 100, 50] } as const;
/** Reads a count by banknote: only known notes, whole numbers. Null when nothing was counted. */
export function readBills(text: string | undefined, currency: string): Record<string, number> | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const notes: readonly number[] = currency === "CDF" ? BANKNOTES.CDF : BANKNOTES.USD;
    const kept = notes.flatMap((note) => (Number.isInteger(parsed[note]) && Number(parsed[note]) > 0 && Number(parsed[note]) < 1e6 ? [[String(note), Number(parsed[note])] as const] : []));
    return kept.length > 0 ? Object.fromEntries(kept) : null;
  } catch {
    return null;
  }
}

export interface GridCell {
  day: string;
  direction: "in" | "out";
  key: string;
  amount: number;
  locked: boolean;
  pending: boolean;
  waiting: number;
  request_id: string | null;
}
export interface Grid {
  allowed: boolean;
  closed: boolean;
  opening: number;
  cells: GridCell[];
  /** Transfers, exchanges and corrections: they move the balance but have no column. */
  other: { day: string; amount: number }[];
}

import { describe, expect, it } from "vitest";
import { basisFromBooks, budgetUse, cashSteps, forecastFor, gapSteps, itemAmount, monthShare, monthsBetween, plannedMonth, plannedYear, planFor, readBills, reportFor, seriesFor, treasury, trendOf, trendYear, wholePeriod, whyLine, type Book, type Cell, type PlanSource } from "./book";
import { DECISIONS, levelFor } from "./team";

const cell = (month: string, direction: "in" | "out", key: string, usd: number, more: Partial<Cell> = {}): Cell => ({ month, direction, key, rubric: direction === "out" ? key : null, category: direction === "in" ? key : "Dépense courante", project: null, account: "a", usd, ...more });
const book = (cells: Cell[]): Book => ({ allowed: true, rate: 2500, cells, days: [], tops: [], largest: [], unexplained: [], explained: [], items: {}, committed: [], balances: [], line: [] });
const source = (more: Partial<PlanSource> = {}): PlanSource => ({
  lines: [
    { year: 2027, direction: "in", key: "Dîme", amount: 12000, months: null },
    { year: 2027, direction: "in", key: "Offrande", amount: 6000, months: null },
    { year: 2027, direction: "in", key: "Autre contribution", amount: 1000, months: null },
    { year: 2027, direction: "out", key: "prog", amount: 5000, months: null },
    { year: 2027, direction: "out", key: "logis", amount: 1200, months: [1200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  ],
  items: [{ id: "i", label: "Garde", account_id: "a", rubric: "fixes", expense_kind: "fixe", currency: "CDF", amount: 250000, frequency: "mensuel", starts_on: "2027-01-05", active: true, yearly_change: { "2027": 10 } }],
  activities: [{ id: "x", title: "Retraite", starts_on: "2027-03-10", expense: 4000, income: 500 }],
  projects: [{ id: "p", name: "Parcelle", target: 36500, currency: "USD", starts_on: "2027-01-01", ends_on: "2027-12-31" }],
  trends: new Map(),
  rate: 2500,
  today: "2027-06-15",
  ...more,
});

describe("the plan of a period", () => {
  it("adds up a year", () => {
    const plan = planFor(source(), "2027-01-01", "2027-12-31");
    expect(plannedYear(source(), 2027, "in", "Autre contribution")).toBe(1500);
    expect(plannedYear(source(), 2027, "out", "prog")).toBe(1000);
    expect(plannedYear(source(), 2027, "out", "dimes")).toBe(1800);
    expect(Math.round(plan.recurring)).toBe(1320);
    expect(plan.activity).toBe(4000);
    expect(Math.round(plan.totalIn)).toBe(12000 + 6000 + 1500 + 36500);
    expect(Math.round(plan.totalOut)).toBe(1320 + 4000 + 1800 + 1000 + 1200 + 36500);
  });
  it("follows the months typed, then the trend, then twelve equal parts", () => {
    expect(plannedMonth(source(), 2027, "out", "logis", 1)).toBe(1200);
    expect(plannedMonth(source(), 2027, "out", "logis", 2)).toBe(0);
    expect(monthShare(source(), 2027, "in", "Dîme", 4)).toBeCloseTo(1 / 12);
    const trend = trendOf([cell("2026-01", "in", "Dîme", 300), cell("2026-02", "in", "Dîme", 100)], 2026, "2027-06-15");
    expect(plannedMonth(source({ trends: new Map([[2027, trend]]) }), 2027, "in", "Dîme", 1)).toBe(9000);
  });
  it("completes the year being lived with its average", () => {
    const trend = trendOf([cell("2027-01", "in", "Dîme", 100), cell("2027-02", "in", "Dîme", 300), cell("2027-03", "in", "Dîme", 5000)], 2027, "2027-03-20");
    expect(trend.get("in|Dîme")?.[2]).toBeCloseTo(200 / 2400);
  });
  it("counts part of a month for its days", () => {
    expect(planFor(source(), "2027-04-01", "2027-04-15").income["Dîme"]).toBe(500);
  });
  it("applies the change of the year only", () => {
    expect(itemAmount({ amount: 100, yearly_change: { "2027": -5 } }, 2027)).toBe(95);
    expect(itemAmount({ amount: 100, yearly_change: { "2027": -5 } }, 2028)).toBe(100);
  });
  it("takes the last year that has entries as the trend", () => {
    expect([trendYear(2028, 2026, 2026), trendYear(2027, 2025, 2027), trendYear(2026, 2026, 2026), trendYear(2025, 2026, 2026), trendYear(2027, null, null)]).toEqual([2026, 2026, 2026, null, null]);
  });
});

describe("the report", () => {
  const books = book([cell("2027-01", "in", "Dîme", 900), cell("2027-02", "in", "Dîme", 1500), cell("2027-01", "in", "Offrande spéciale", 50, { project: "old" }), cell("2027-01", "out", "logis", 1500), cell("2027-02", "out", "oth", 20)]);
  const report = reportFor(books, planFor(source({ projects: [] }), "2027-01-01", "2027-02-28"));
  it("compares line by line and keeps gifts outside the budget apart", () => {
    expect(report.lines.find((line) => line.key === "cat:Dîme")).toMatchObject({ actual: 2400, gap: 400 });
    expect(report.lines.find((line) => line.key === "logis")).toMatchObject({ planned: 1200, gap: -300 });
    expect(report.outside).toBe(50);
    expect(report.lines.some((line) => line.key === "oth")).toBe(true);
  });
  it("explains a line", () => {
    const line = report.lines.find((row) => row.key === "cat:Dîme")!;
    expect(whyLine(line, books, "2027-01-01", "2027-02-28")).toMatchObject({ kind: "above", percent: 120, best: { month: "2027-02", usd: 1500 } });
    expect(whyLine(report.lines.find((row) => row.key === "logis")!, books, "2027-01-01", "2027-02-28")).toMatchObject({ kind: "over", percent: 25 });
  });
  it("links the opening and closing balances, whatever is missing being an adjustment", () => {
    const steps = cashSteps(report, 100, 1030);
    expect(steps[0].value).toBe(100);
    expect(steps.slice(1, -1).reduce((sum, step) => sum + step.value, 100)).toBeCloseTo(1030);
    const gaps = gapSteps(report);
    expect(gaps.slice(1, -1).reduce((sum, step) => sum + step.value, gaps[0].value)).toBeCloseTo(gaps[gaps.length - 1].value);
  });
  it("forecasts from the budget, or from the pace without one", () => {
    const none = forecastFor(source({ lines: [], items: [], activities: [], projects: [] }), book([cell("2027-01", "in", "Dîme", 365)]), "2027-12-30");
    expect(none.hasBudget).toBe(false);
    expect(none.realIn + none.restIn).toBeCloseTo((365 * 365) / 364);
    expect(forecastFor(source(), books, "2027-12-31").restIn).toBe(0);
  });
  it("counts what is on its way through the signatures", () => {
    const use = budgetUse(source(), { ...book([cell("2027-01", "out", "rec", 100, { category: "Coût fixe" })]), committed: [{ kind: "fixe", activity: null, usd: 20 }] }, 2027);
    expect(use[0]).toMatchObject({ kind: "fixe", used: 120 });
    expect(use[2].planned).toBe(4000);
  });
  it("brings the months lived to twelve", () => {
    expect(basisFromBooks(book([cell("2026-01", "in", "Dîme", 1100)]), 2026, "2026-12-28")?.income["Dîme"]).toBe(1200);
    expect(basisFromBooks(book([]), 2028, "2026-12-28")).toBeNull();
    expect(basisFromBooks(book([]), 2026, "2026-01-28")).toBeNull();
  });
  it("cuts a single month into weeks", () => {
    const days = { days: [{ on: "2026-11-01", income: 5, expense: 0 }, { on: "2026-11-30", income: 0, expense: 7 }] };
    const weeks = seriesFor(days, "2026-11-01", "2026-11-30");
    expect(weeks).toHaveLength(5);
    expect(weeks[4]).toMatchObject({ to: "2026-11-30", expense: 7 });
    expect(seriesFor(days, "2026-10-01", "2026-11-30")).toHaveLength(2);
  });
});

describe("periods, banknotes and treasury", () => {
  it("gives whole periods", () => {
    expect(wholePeriod("week", "2026-12-28", null)).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(wholePeriod("week", "2027-01-03", null)).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(wholePeriod("last_month", "2027-01-10", null)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(wholePeriod("quarter", "2027-02-10", null)).toEqual({ from: "2027-01-01", to: "2027-03-31" });
    expect(wholePeriod("all", "2027-02-10", "2026-01-02")).toEqual({ from: "2026-01-02", to: "2027-02-10" });
    expect(monthsBetween("2026-11-15", "2027-01-02")).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
  it("keeps only real notes and whole numbers", () => {
    expect(readBills('{"100":2,"3":4,"50":-1,"20":1.5}', "USD")).toEqual({ "100": 2 });
    expect(readBills('{"20000":3}', "CDF")).toEqual({ "20000": 3 });
    expect(readBills("nope", "USD")).toBeNull();
  });
  it("adds both currencies in dollars", () => {
    expect(treasury({ balances: [{ account: "a", currency: "USD", before: 10, after: 20 }, { account: "b", currency: "CDF", before: 0, after: 5000 }] }, 2500)).toEqual({ before: 10, after: 22 });
  });
});

describe("who decides", () => {
  const level = (key: string, rights: string[]) => levelFor(DECISIONS.find((row) => row.key === key)!, rights);
  it("reads the letters from the real rights", () => {
    expect([level("enter", ["view", "enter"]), level("transfer", ["view", "enter", "validate"]), level("authorize", ["authorize", "view"]), level("budget", ["view"]), level("budget", [])]).toEqual(["E", "V", "A", "C", null]);
  });
});

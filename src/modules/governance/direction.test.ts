import { describe, expect, it } from "vitest";
import { barTone, explain, titheView, type MonthRow, type YearView } from "./direction";

const row = (over: Partial<MonthRow> = {}): MonthRow => ({ income: 0, expense: 0, tithe: 0, titheUsd: 0, titheCdf: 0, titheBudget: 0, ...over });
const months = (values: Partial<MonthRow>[]) => Array.from({ length: 12 }, (_, index) => row(values[index]));
const view = (over: Partial<YearView> = {}): YearView => ({ year: 2026, lived: 12, current: false, months: months([]), income: 0, expense: 0, plannedIn: 0, plannedOut: 0, usedIn: 0, usedOut: 0, hasBudget: false, headings: [], contributions: [], unassigned: 0, balances: [], ...over });
const none = { envelope: 0, recurring: 0, items: [] };

describe("tithes", () => {
  it("leaves the running month out of the average and the trend", () => {
    const result = titheView(view({ current: true, lived: 5, months: months([{ tithe: 100 }, { tithe: 200 }, { tithe: 300 }, { tithe: 400 }, { tithe: 10 }]) }));
    expect(result.average).toBe(250);
    expect(result.best).toBe(3);
    expect(result.running).toBe(4);
    expect(result.trend?.slope).toBeCloseTo(100);
    expect(result.trend?.spread).toBeCloseTo(0);
    expect(result.trend?.months.map((month) => [month.index, Math.round(month.value)])).toEqual([[4, 500], [5, 600], [6, 700], [7, 800], [8, 900], [9, 1000]]);
  });
  it("forecasts nothing from two months, and never below zero", () => {
    expect(titheView(view({ current: true, lived: 3, months: months([{ tithe: 5 }, { tithe: 9 }]) })).trend).toBeNull();
    const falling = titheView(view({ months: months([{ tithe: 30 }, { tithe: 20 }, { tithe: 10 }]) }));
    expect(falling.trend?.months[0].index).toBe(12);
    expect(falling.trend?.sum).toBe(0);
  });
});

describe("remarks", () => {
  const keys = (notes: ReturnType<typeof explain>) => notes.map((note) => `${note.key}:${note.tone}`);
  it("says when nothing is recorded and no budget exists", () => {
    expect(keys(explain(view({ lived: 0 }), null, none, [], 2300, "2026-06-10"))).toEqual(["nothing:plain", "noBudget:watch", "rate:plain"]);
  });
  it("warns about headings over, near and without budget, and spending ahead of the calendar", () => {
    const notes = explain(
      view({ current: true, lived: 6, months: months([{ income: 100, expense: 50 }, { income: 60, expense: 90 }, {}, {}, { income: 50, expense: 1 }]), income: 210, expense: 141, plannedIn: 400, plannedOut: 200, usedIn: 210, usedOut: 141, headings: [{ key: "culte", planned: 50, actual: 60 }, { key: "logis", planned: 50, actual: 45 }, { key: "admin", planned: 0, actual: 5 }], unassigned: 3 }),
      { fund: -1, spent: 10, budget: 100, open: 0, helped: 0 }, { envelope: 70, recurring: 10, items: ["x"] },
      [{ reference: "D-2", usd: 5, asked_on: "2026-06-05" }, { reference: "D-1", usd: 7, asked_on: "2026-06-01" }], 2300, "2026-06-10",
    );
    expect(keys(notes)).toEqual(["totals:plain", "fast:watch", "peaks:plain", "negative:plain", "over:alert", "near:watch", "unbudgeted:watch", "unassigned:watch", "social:plain", "socialGap:watch", "socialNegative:alert", "requests:watch", "rate:plain"]);
    expect(notes.find((note) => note.key === "requests")).toMatchObject({ count: 2, usd: 12, oldest: "D-1", days: 9 });
  });
  it("colours a bar by what is left of its budget", () => {
    expect([89, 90, 100, 101].map((actual) => barTone({ key: "a", planned: 100, actual }))).toEqual(["ok", "near", "near", "over"]);
    expect(barTone({ key: "a", planned: 0, actual: 9 })).toBe("ok");
  });
});

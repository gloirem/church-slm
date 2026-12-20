import { describe, expect, it } from "vitest";
import { extractFinanceState, periodRange, summarizeFinanceState, topSlices } from "./model";

describe("finance periods", () => {
  it("gives the range of each period ending today", () => {
    expect(periodRange("month", "2026-12-20")).toEqual({ from: "2026-12-01", to: "2026-12-20" });
    expect(periodRange("quarter", "2026-12-20")).toEqual({ from: "2026-10-01", to: "2026-12-20" });
    expect(periodRange("quarter", "2026-02-03")).toEqual({ from: "2026-01-01", to: "2026-02-03" });
    expect(periodRange("year", "2026-12-20")).toEqual({ from: "2026-01-01", to: "2026-12-20" });
    expect(periodRange("all", "2026-12-20").from).toBe("2000-01-01");
  });
});

describe("chart slices", () => {
  it("keeps the largest and groups the rest", () => {
    const slices = [5, 40, 1, 30, 20, 4].map((value, index) => ({ label: `c${index}`, value }));
    expect(topSlices(slices, 4, "Autres")).toEqual([{ label: "c1", value: 40 }, { label: "c3", value: 30 }, { label: "c4", value: 20 }, { label: "Autres", value: 10 }]);
    expect(topSlices(slices.slice(0, 2), 4, "Autres")).toHaveLength(2);
    expect(topSlices([{ label: "zero", value: 0 }], 4, "Autres")).toEqual([]);
  });
});

describe("reading the earlier finance tool's file", () => {
  const state = { caisses: [{ id: "gen" }], tx: [{ date: "2026-03-01" }, { date: "2026-01-05" }], projets: [{}], subs: [{}, {}], items: [], budget: { "2027": {} } };
  it("finds the data in the page, in a wrapped export and in a plain export", () => {
    const page = `<!DOCTYPE html><html><head><script id="seed" type="application/json" data-app>${JSON.stringify({ at: "x", S: state })}</script></head><body><script>alert(1)</script></body></html>`;
    expect(extractFinanceState(page)).toEqual(state);
    expect(extractFinanceState(JSON.stringify({ S: state }))).toEqual(state);
    expect(extractFinanceState(JSON.stringify(state))).toEqual(state);
  });
  it("refuses anything else", () => {
    expect(extractFinanceState("<html><body>rien</body></html>")).toBeNull();
    expect(extractFinanceState("pas du json")).toBeNull();
    expect(extractFinanceState(JSON.stringify({ tx: [] }))).toBeNull();
    expect(extractFinanceState("null")).toBeNull();
  });
  it("summarises what the file holds", () => {
    expect(summarizeFinanceState(state)).toEqual({ entries: 2, accounts: 1, projects: 1, pledges: 2, recurring: 0, budgetYears: 1, from: "2026-01-05", to: "2026-03-01" });
  });
});

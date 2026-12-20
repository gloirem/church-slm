import { describe, expect, it } from "vitest";
import { extractFinanceState, periodRange, summarizeFinanceState, topSlices } from "./model";
import { circuitFor, occurrences, parseAmount } from "./model";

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

describe("finance operations", () => {
  it("picks the approval circuit from the amount", () => {
    expect(circuitFor(49.99, "USD")).toEqual([0]);
    expect(circuitFor(50, "USD")).toEqual([0, 1, 2]);
    expect(circuitFor(1000, "USD")).toEqual([0, 1, 2, 3]);
    expect(circuitFor(149999, "CDF")).toEqual([0]);
    expect(circuitFor(3000000, "CDF")).toEqual([0, 1, 2, 3]);
    expect(circuitFor(300, "USD", { usd_low: 500, usd_high: 1000, cdf_low: 1, cdf_high: 2 })).toEqual([0]);
  });
  it("lists the due dates of a scheduled cost", () => {
    expect(occurrences({ starts_on: "2027-01-31", frequency: "mensuel" }, "2027-02-01", "2027-04-30")).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(occurrences({ starts_on: "2027-01-04", frequency: "hebdo" }, "2027-01-10", "2027-01-25")).toEqual(["2027-01-11", "2027-01-18", "2027-01-25"]);
    expect(occurrences({ starts_on: "2027-01-15", frequency: "trimestriel" }, "2027-01-01", "2027-12-31")).toEqual(["2027-01-15", "2027-04-15", "2027-07-15", "2027-10-15"]);
    expect(occurrences({ starts_on: "2027-06-01", frequency: "annuel" }, "2027-01-01", "2027-05-31")).toEqual([]);
  });
  it("reads typed amounts", () => {
    expect(parseAmount("1 250,50")).toBe(1250.5);
    expect(parseAmount("85000")).toBe(85000);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("12,345")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });
});

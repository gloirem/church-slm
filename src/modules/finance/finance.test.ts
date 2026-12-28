import { describe, expect, it } from "vitest";
import { extractFinanceState, periodRange, summarizeFinanceState, topSlices, cleanReference, isOperator, isReference, spacedPhone, supplierPurchases, supplierState, type SupplierPayment } from "./model";
import { budgetRows, circuitFor, lastMonths, occurrences, parseAmount, readPayment, signedSum } from "./model";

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

describe("finance control", () => {
  it("builds budget against actual, with computed fixed costs and tithe of tithes", () => {
    const rows = budgetRows(
      { allowed: true, rate: 2500, lines: [{ direction: "in", key: "Dîme", amount: 30000 }, { direction: "in", key: "Offrande", amount: 12000 }, { direction: "out", key: "logis", amount: 6000 }], income: [{ key: "Dîme", usd: 26400 }, { key: "Don", usd: 500 }], expense: [{ key: "logis", usd: 5400 }, { key: "none", usd: 20 }, { key: "fixes", usd: 14200 }] },
      15000,
    );
    expect(rows.income.find((row) => row.key === "Dîme")).toEqual({ key: "Dîme", budget: 30000, actual: 26400 });
    expect(rows.income.at(-1)).toEqual({ key: "Don", budget: 0, actual: 500 });
    expect(rows.expense[0]).toEqual({ key: "fixes", budget: 15000, actual: 14200, computed: true });
    expect(rows.expense[1]).toEqual({ key: "dimes", budget: 4200, actual: 0, computed: true });
    expect(rows.expense.find((row) => row.key === "logis")).toEqual({ key: "logis", budget: 6000, actual: 5400 });
    expect(rows.expense.at(-1)).toEqual({ key: "none", budget: 0, actual: 20 });
  });
  it("takes activities out of the special programmes line and adds what they bring in", () => {
    const report: Parameters<typeof budgetRows>[0] = { allowed: true, rate: 2500, lines: [{ direction: "out", key: "prog", amount: 40000 }, { direction: "in", key: "Autre contribution", amount: 27000 }], income: [], expense: [] };
    const linked = budgetRows(report, 0, { expense: 39850, income: 4400 });
    expect(linked.expense.find((row) => row.key === "prog")).toMatchObject({ budget: 40000, activities: 39850 });
    expect(linked.income.find((row) => row.key === "Autre contribution")).toMatchObject({ budget: 31400, activities: 4400 });
    expect(budgetRows(report, 0, { expense: 45000, income: 0 }).expense.find((row) => row.key === "prog")?.budget).toBe(45000);
    expect(budgetRows(report, 0).expense.find((row) => row.key === "prog")).toEqual({ key: "prog", budget: 40000, actual: 0 });
  });
  it("lists the last months, newest first", () => {
    expect(lastMonths("2027-02-10", 4)).toEqual(["2027-02", "2027-01", "2026-12", "2026-11"]);
  });
});

describe("payments", () => {
  it("requires operator and reference for mobile money", () => {
    expect(readPayment({ payment_method: "mobile_money", payment_provider: "mpesa", payment_reference: " QX7ABC " })).toEqual({ ok: true, value: { payment_method: "mobile_money", payment_provider: "mpesa", payment_reference: "QX7ABC" } });
    expect(readPayment({ payment_method: "mobile_money", payment_provider: "", payment_reference: "" })).toEqual({ ok: false, errors: { payment_provider: "required", payment_reference: "required" } });
  });
  it("clears the reference for cash and fills the bank for a bank payment", () => {
    expect(readPayment({ payment_method: "cash", payment_reference: "x123" })).toEqual({ ok: true, value: { payment_method: "cash", payment_provider: null, payment_reference: null } });
    expect(readPayment({ payment_method: "bank", payment_reference: "VIR-889" })).toEqual({ ok: true, value: { payment_method: "bank", payment_provider: "bank", payment_reference: "VIR-889" } });
    expect(readPayment({})).toEqual({ ok: true, value: { payment_method: null, payment_provider: null, payment_reference: null } });
  });
  it("sums entries with their sign", () => {
    expect(signedSum([{ direction: "in", amount: 1000 }, { direction: "out", amount: 200.1 }, { direction: "in", amount: 0.2 }])).toBe(800.1);
  });
});

describe("gifts by mobile money", () => {
  it("reads a number and a reference as people write them", () => {
    expect(spacedPhone("+243810000001")).toBe("+243 810 000 001");
    expect(cleanReference(" qx7 abc 123 ")).toBe("QX7ABC123");
    expect(isReference("QX7ABC123")).toBe(true);
    expect(isReference("AB")).toBe(false);
  });
  it("offers mobile money operators only", () => {
    expect(isOperator("orange_money")).toBe(true);
    expect(isOperator("bank")).toBe(false);
  });
});

describe("supplier payments", () => {
  const row = (label: string, due_on: string, amount: number, extra: Partial<SupplierPayment> = {}): SupplierPayment => ({
    id: label, purchase: "Solaire", supplier: "V", label, due_on, amount, currency: "USD", rubric: "logis", set_aside_reason: null, request_id: null, request_reference: null, request_status: null, request_amount: null, ...extra,
  });
  it("offers a payment for validation 14 days before its date", () => {
    expect(supplierState(row("a", "2027-01-11", 1), "2026-12-28")).toBe("toValidate");
    expect(supplierState(row("a", "2027-01-12", 1), "2026-12-28")).toBe("upcoming");
    expect(supplierState(row("a", "2027-01-12", 1, { request_status: "authorized" }), "2026-12-28")).toBe("sent");
  });
  it("counts what was paid at the amount paid, and leaves out what was set aside", () => {
    const [solar] = supplierPurchases([row("a", "2027-01-05", 3000, { request_status: "paid", request_amount: 2900 }), row("b", "2027-02-05", 1000), row("c", "2027-03-05", 1000, { set_aside_reason: "x" })]);
    expect(solar).toMatchObject({ total: 3900, paid: 2900, left: 1000 });
  });
});

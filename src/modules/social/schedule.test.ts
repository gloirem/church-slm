import { describe, expect, it } from "vitest";
import { addDays, budgetByHeading, lastDay, MANUAL, monday, monthlyDates, occurrences, shiftMonth, stepDue, type Recurring } from "./schedule";
import { REGISTERS } from "./model";

const need = (over: Partial<Recurring>): Recurring => ({ id: "1", label: "Besoin", heading: "other", currency: "USD", amount: 10, months: [1], day: 10, beneficiary_ids: [], ...over });
const all = Array.from({ length: 12 }, (_, index) => index + 1);
// The church's own 2027 budget (file of 20 Dec 2026).
const NEEDS = [
  need({ label: "Assistance mensuelle", currency: "CDF", amount: 180000, months: all }),
  need({ heading: "schooling", amount: 1000, months: [9], day: 1 }),
  need({ heading: "schooling", amount: 300, months: [1, 4, 9] }),
  need({ heading: "medical", amount: 60, months: all, day: 15 }),
  need({ heading: "operations", amount: 30, months: all, day: 5 }),
  need({ heading: "operations", amount: 120, months: [5], day: 15 }),
  need({ heading: "christmas", amount: 4000, months: [12], day: 15 }),
];

describe("the social department's schedule", () => {
  it("adds up to the voted 2027 budget", () => {
    const rows = Object.values(budgetByHeading(NEEDS, { bereavement: 1900, medical: 2200, other: 2360.87, reserve: 500 }, 2300));
    expect(Math.round(rows.reduce((sum, row) => sum + row.scheduled + row.onNeed, 0))).toBe(15000);
  });
  it("lists each due date in order", () => {
    const list = occurrences(2027, NEEDS);
    expect(list).toHaveLength(12 + 1 + 3 + 12 + 12 + 1 + 1);
    expect(list[0].on).toBe("2027-01-05");
    expect(list.at(-1)?.on).toBe("2027-12-15");
  });
  it("keeps the calendar right", () => {
    expect(monday("2027-01-03")).toBe("2026-12-28");
    expect(lastDay("2027-02")).toBe("2027-02-28");
    expect(shiftMonth("2027-12", 1)).toBe("2028-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthlyDates("2027-01").map((event) => event.on)).toEqual(["2027-01-01", "2027-01-03", "2027-01-09", "2027-01-31"]);
  });
  it("gives a vital request one day", () => {
    expect(stepDue("2027-01-10", "P1", "prio")).toBe("2027-01-11");
    expect(stepDue("2027-01-10", "P2", "prio7")).toBe("2027-01-17");
    expect(stepDue("2027-01-10", "P2", null)).toBeNull();
  });
  it("has criteria and a period for every register", () => {
    for (const register of REGISTERS) {
      expect((MANUAL.criteria as Record<string, string[]>)[register].length).toBeGreaterThan(1);
      expect((MANUAL.months as Record<string, number>)[register]).toBeGreaterThan(0);
    }
  });
});

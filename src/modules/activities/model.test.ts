import { describe, expect, it } from "vitest";
import { barIn, calendarFile, daysWithoutSpeaker, defaultYear, fundsOf, lengthOf, monthWeeks, shiftMonth, stateOf, sumLines, taskState } from "./model";

const marathon = { starts_on: "2027-01-25", ends_on: "2027-02-07", status: "planned" };

describe("activities", () => {
  it("counts the first and the last day", () => {
    expect(lengthOf(marathon)).toBe(14);
    expect(lengthOf({ starts_on: "2027-01-15", ends_on: "2027-01-15" })).toBe(1);
  });
  it("knows where an activity stands", () => {
    expect(stateOf(marathon, "2027-01-24")).toBe("upcoming");
    expect(stateOf(marathon, "2027-01-25")).toBe("ongoing");
    expect(stateOf(marathon, "2027-02-07")).toBe("ongoing");
    expect(stateOf(marathon, "2027-02-08")).toBe("ended");
    expect(stateOf({ ...marathon, status: "done" }, "2027-02-08")).toBe("done");
    expect(stateOf({ ...marathon, status: "cancelled" }, "2027-01-01")).toBe("cancelled");
  });
  it("says how late or how soon an action is", () => {
    expect(taskState({ done_on: null, due_on: "2027-01-01" }, "2027-01-04")).toEqual({ state: "late", days: 3 });
    expect(taskState({ done_on: null, due_on: "2027-01-04" }, "2027-01-04").state).toBe("today");
    expect(taskState({ done_on: null, due_on: "2027-01-10" }, "2027-01-04")).toEqual({ state: "soon", days: 6 });
    expect(taskState({ done_on: "2027-01-03", due_on: "2027-01-01" }, "2027-01-04").state).toBe("done");
    expect(taskState({ done_on: null, due_on: null }, "2027-01-04").state).toBe("undated");
  });
  it("opens next year's calendar from November, once it exists", () => {
    expect(defaultYear("2026-12-28", [2026, 2027])).toBe(2027);
    expect(defaultYear("2026-12-28", [2026])).toBe(2026);
    expect(defaultYear("2026-10-31", [2026, 2027])).toBe(2026);
  });
  it("adds budget lines and finance requests", () => {
    const lines = [{ direction: "out", amount: 400 }, { direction: "out", amount: 250.55 }, { direction: "in", amount: 200 }];
    expect(sumLines(lines, "out")).toBe(650.55);
    expect(sumLines(lines, "in")).toBe(200);
    expect(fundsOf([{ status: "paid", usd: 100 }, { status: "authorized", usd: 50 }, { status: "in_progress", usd: 25 }, { status: "rejected", usd: 999 }])).toEqual({ paid: 100, engaged: 75 });
  });
  it("finds the days nobody covers, only when every speaker has a period", () => {
    const samson = { from_on: "2027-01-25", to_on: "2027-01-31" };
    expect(daysWithoutSpeaker(marathon, [samson, { from_on: "2027-02-01", to_on: "2027-02-07" }])).toEqual([]);
    expect(daysWithoutSpeaker(marathon, [samson, { from_on: "2027-02-02", to_on: "2027-02-06" }])).toEqual(["2027-02-01", "2027-02-07"]);
    expect(daysWithoutSpeaker(marathon, [samson, { from_on: null, to_on: null }])).toEqual([]);
    expect(daysWithoutSpeaker(marathon, [])).toEqual([]);
  });
  it("places bars inside the year", () => {
    expect(barIn(2027, "2027-01-01", "2027-12-31")).toEqual({ left: 0, width: 100 });
    const over = barIn(2027, "2027-12-30", "2028-01-10");
    expect(over.left + over.width).toBeCloseTo(100);
  });
  it("lays out a month from Monday to Sunday", () => {
    const weeks = monthWeeks("2027-02");
    expect(weeks).toHaveLength(4);
    expect(weeks[0][0]).toBe("2027-02-01");
    expect(monthWeeks("2027-01")[0][0]).toBe("2026-12-28");
    expect(monthWeeks("2027-01")).toHaveLength(5);
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2027-12", 1)).toBe("2028-01");
  });
  it("writes a calendar file that ends the day after, escapes and folds", () => {
    const file = calendarFile("Calendrier", [{ id: "a", title: "Retraite, prière; jeûne", from: "2027-02-16", to: "2027-02-19", details: "é".repeat(80), place: null, category: "Retraite" }], "2026-12-28");
    expect(file).toContain("DTSTART;VALUE=DATE:20270216\r\nDTEND;VALUE=DATE:20270220");
    expect(file).toContain("SUMMARY:Retraite\\, prière\\; jeûne");
    expect(file.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(file).not.toContain("LOCATION");
  });
});

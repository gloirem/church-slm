import { describe, expect, it } from "vitest";
import { amountDue, byCurrency, cleanCode, eventTitle, isEventsTab, isPlanTab, TICKET_CODE } from "./model";

describe("events model", () => {
  it("picks the title in the reader's language, then the other one", () => {
    expect(eventTitle({ fr: "Conférence", en: "Conference" }, "en")).toBe("Conference");
    expect(eventTitle({ fr: "Conférence" }, "en")).toBe("Conférence");
    expect(eventTitle({ en: "Retreat" }, "fr")).toBe("Retreat");
    expect(eventTitle(null, "fr")).toBe("");
  });
  it("splits budget totals by direction and currency", () => {
    expect(byCurrency({ "out:USD": 150, "in:USD": 300, "out:CDF": 20000 }, "out")).toEqual({ USD: 150, CDF: 20000 });
    expect(byCurrency({}, "in")).toEqual({});
  });
  it("computes what is still due, never below zero", () => {
    expect(amountDue(10, 1, 5)).toBe(15);
    expect(amountDue(10, 0, 25)).toBe(0);
    expect(amountDue(0, 3, 0)).toBe(0);
  });
  it("cleans a typed ticket code", () => {
    expect(cleanCode(" abcd-efgh 2345 ")).toBe("ABCDEFGH2345");
    expect(TICKET_CODE.test("ABCDEFGH2345")).toBe(true);
    expect(TICKET_CODE.test("ABCDEFGH2341")).toBe(false);
    expect(TICKET_CODE.test("ABCDEFGHI345")).toBe(false);
  });
  it("knows its tabs", () => {
    expect(isEventsTab("approvals")).toBe(true);
    expect(isEventsTab("nope")).toBe(false);
    expect(isPlanTab("door")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { change, daysLeft, dpActions, dueSoon, periodLabel, periodRange, readFigure, reportRange, riskLevel, roleName } from "./model";

describe("governance model", () => {
  it("computes the period ranges", () => {
    expect(periodRange("month", "2026-12-21")).toEqual({ from: "2026-12-01", to: "2026-12-21" });
    expect(periodRange("quarter", "2026-11-05")).toEqual({ from: "2026-10-01", to: "2026-11-05" });
    expect(periodRange("year", "2026-12-21")).toEqual({ from: "2026-01-01", to: "2026-12-21" });
    expect(periodRange("12m", "2026-03-10")).toEqual({ from: "2025-04-01", to: "2026-03-10" });
  });

  it("reads figures, keeping withheld small counts", () => {
    expect(readFigure(12)).toBe(12);
    expect(readFigure("<5")).toBe("<5");
    expect(readFigure("7")).toBe(7);
    expect(readFigure(undefined)).toBeNull();
    expect(readFigure("abc")).toBeNull();
  });

  it("counts days to a due date", () => {
    expect(daysLeft("2026-12-31", "2026-12-21")).toBe(10);
    expect(daysLeft("2026-12-20", "2026-12-21")).toBe(-1);
  });

  it("offers no answer before identity is checked for access, correction and deletion", () => {
    expect(dpActions({ status: "in_review", kind: "access", identity_checked_at: null }).complete).toBe(false);
    expect(dpActions({ status: "in_review", kind: "objection", identity_checked_at: null }).complete).toBe(true);
    expect(dpActions({ status: "in_review", kind: "access", identity_checked_at: "2026-12-21T10:00:00Z" }).export).toBe(true);
    expect(dpActions({ status: "completed", kind: "access", identity_checked_at: "x" }).refuse).toBe(false);
  });

  it("names roles in the reader's language", () => {
    expect(roleName({ fr: "Pasteur principal", en: "Senior Pastor" }, "en")).toBe("Senior Pastor");
    expect(roleName({ fr: "Pasteur principal" }, "en")).toBe("Pasteur principal");
    expect(roleName(null, "fr")).toBe("");
  });
});

describe("governance documents", () => {
  it("flags review and expiry dates", () => {
    expect(dueSoon("2026-12-20", "2026-12-21", 30)).toBe("past");
    expect(dueSoon("2027-01-10", "2026-12-21", 30)).toBe("soon");
    expect(dueSoon("2027-06-10", "2026-12-21", 30)).toBeNull();
    expect(dueSoon(null, "2026-12-21", 30)).toBeNull();
  });
});

describe("risk levels", () => {
  it("bands likelihood × impact", () => {
    expect(riskLevel(1)).toBe("low");
    expect(riskLevel(6)).toBe("medium");
    expect(riskLevel(12)).toBe("high");
    expect(riskLevel(25)).toBe("critical");
  });
});

describe("analytics", () => {
  it("computes report periods", () => {
    expect(reportRange("last_month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(reportRange("last_year", "2026-12-21")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(reportRange("quarter", "2026-12-21")).toEqual({ from: "2026-10-01", to: "2026-12-21" });
  });
  it("computes changes and labels", () => {
    expect(change(120, 100)).toBe(20);
    expect(change(5, 0)).toBeNull();
    expect(periodLabel("2026-04-01", "quarter", "fr")).toBe("T2 2026");
    expect(periodLabel("2026-04-01", "quarter", "en")).toBe("Q2 2026");
    expect(periodLabel("2026-04-01", "year", "en")).toBe("2026");
  });
});

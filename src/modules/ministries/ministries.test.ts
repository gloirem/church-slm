import { describe, expect, it } from "vitest";
import { budgetUse, periodStart, reportingCompliance, roleRank } from "./model";

describe("ministries model", () => {
  it("finds the first day of a report period", () => {
    expect(periodStart("month", "2026-12-20")).toBe("2026-12-01");
    expect(periodStart("quarter", "2026-11-03")).toBe("2026-10-01");
    expect(periodStart("year", "2026-05-09")).toBe("2026-01-01");
    expect(periodStart("week", "2026-12-20")).toBe("2026-12-14");
    expect(periodStart("week", "2026-12-14")).toBe("2026-12-14");
  });
  it("puts leaders first", () => {
    expect(["member", "leader", "volunteer", "assistant"].sort((a, b) => roleRank(a) - roleRank(b))).toEqual(["leader", "assistant", "member", "volunteer"]);
  });
  it("measures budget use and reporting", () => {
    expect(budgetUse({ budget_usd: 1000, paid_usd: 300, committed_usd: 120 })).toBe(42);
    expect(budgetUse({ budget_usd: 0, paid_usd: 50, committed_usd: 0 })).toBeNull();
    expect(reportingCompliance({ reports_due: 11, reports_submitted: 9 })).toBe(82);
    expect(reportingCompliance({ reports_due: 0, reports_submitted: 0 })).toBeNull();
  });
});

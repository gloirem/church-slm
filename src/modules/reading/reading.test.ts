import { describe, expect, it } from "vitest";
import { isAdminRoute } from "@/modules/admin/sections";
import { correctionSchema, countsSchema, sessionSchema } from "@/modules/attendance/schemas";
import { isCheckInCode, safeNextPath } from "@/modules/portal/model";
import { dayDate, dayNumberOn, daysSince, milestonesReached, parseReadingLines, streak, todayIn } from "./model";

const ID = "3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b";
const church = { packageId: "network" } as const;

describe("days of a plan", () => {
  it("maps dates to day numbers and back", () => {
    expect(dayNumberOn("2027-01-01", "2027-01-01")).toBe(1);
    expect(dayNumberOn("2027-01-01", "2027-01-31")).toBe(31);
    expect(dayNumberOn("2027-01-01", "2026-12-30")).toBe(-1);
    expect(dayDate("2027-01-01", 31)).toBe("2027-01-31");
    expect(dayDate("2027-02-27", 3)).toBe("2027-03-01");
  });

  it("knows today in the church's time zone", () => {
    expect(todayIn("Africa/Lubumbashi", new Date("2027-01-01T23:30:00Z"))).toBe("2027-01-02");
    expect(todayIn("UTC", new Date("2027-01-01T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("streak", () => {
  it("counts days in a row ending today, or yesterday while today is still open", () => {
    expect(streak([1, 2, 3], 3)).toBe(3);
    expect(streak([1, 2], 3)).toBe(2);
    expect(streak([1], 3)).toBe(0);
    expect(streak([], 1)).toBe(0);
  });

  it("is repaired when a past day is picked up", () => {
    expect(streak([1, 3, 4], 4)).toBe(2);
    expect(streak([1, 2, 3, 4], 4)).toBe(4);
  });
});

describe("milestones and quiet readers", () => {
  it("names the shares of the plan reached, and 30 days", () => {
    expect(milestonesReached(0, 40)).toEqual([]);
    expect(milestonesReached(10, 40)).toEqual(["p25"]);
    expect(milestonesReached(30, 40)).toEqual(["p25", "p50", "p75", "d30"]);
    expect(milestonesReached(40, 40)).toEqual(["p25", "p50", "p75", "p100", "d30"]);
    expect(milestonesReached(3, 0)).toEqual([]);
  });

  it("counts days since the last reading", () => {
    expect(daysSince("2027-01-01", "2027-01-08")).toBe(7);
    expect(daysSince(null, "2027-01-08")).toBeNull();
  });
});

describe("typing the readings of a plan", () => {
  it("takes one reading per line, with an optional word after a bar", () => {
    expect(parseReadingLines("Jean 1:1-18\n\n  Jean 1:19-51 | Venez et voyez \n| seul")).toEqual([
      { reference: "Jean 1:1-18", note: null },
      { reference: "Jean 1:19-51", note: "Venez et voyez" },
    ]);
  });
});

describe("attendance forms and addresses", () => {
  it("accepts a session and refuses a bad date or kind", () => {
    const good = { branch_id: ID, title: " Culte ", kind: "service", held_on: "2027-01-03", starts_at: "" };
    expect(sessionSchema.parse(good)).toMatchObject({ title: "Culte", starts_at: null });
    expect(sessionSchema.safeParse({ ...good, held_on: "03/01/2027" }).success).toBe(false);
    expect(sessionSchema.safeParse({ ...good, kind: "party" }).success).toBe(false);
  });

  it("reads head counts: empty means not counted, not zero", () => {
    expect(countsSchema.parse({ count_men: "40", count_women: "", count_children: "0" })).toEqual({ count_men: 40, count_women: null, count_children: 0, count_first_time: null });
    expect(countsSchema.safeParse({ count_men: "-3" }).success).toBe(false);
  });

  it("needs a reason for a correction", () => {
    expect(correctionSchema.safeParse({ person_id: ID, present: "1", reason: "" }).success).toBe(false);
    expect(correctionSchema.parse({ person_id: ID, present: "0", reason: "ticked by mistake" }).present).toBe(false);
  });

  it("knows the routes of attendance and reading", () => {
    for (const segment of ["attendance", "reading"]) {
      expect(isAdminRoute(church, `/app/${segment}`)).toBe(true);
      expect(isAdminRoute(church, `/app/${segment}/${ID}`)).toBe(true);
      expect(isAdminRoute(church, `/app/${segment}/new`)).toBe(false);
      expect(isAdminRoute(church, `/app/${segment}/${ID}/x`)).toBe(false);
    }
  });

  it("recognises a check-in code and the reading page as a place to continue", () => {
    expect(isCheckInCode("a".repeat(32))).toBe(true);
    expect(isCheckInCode("A".repeat(32))).toBe(false);
    expect(isCheckInCode("a".repeat(31))).toBe(false);
    expect(safeNextPath("/me/reading")).toBe("/me/reading");
  });
});

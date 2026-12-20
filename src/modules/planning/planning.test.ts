import { describe, expect, it } from "vitest";
import { isAdminRoute } from "@/modules/admin/sections";
import { groupByDay, speakingMinutes, statusesFor } from "./model";

describe("planning helpers", () => {
  it("groups an agenda by the church's own day", () => {
    const days = groupByDay([{ starts_at: "2026-12-21T23:30:00Z" }, { starts_at: "2026-12-21T07:00:00Z" }, { starts_at: "2026-12-22T08:00:00Z" }], "Africa/Lubumbashi");
    expect(days.map((day) => [day.day, day.rows.length])).toEqual([["2026-12-21", 1], ["2026-12-22", 2]]);
    expect(days[1].rows[0].starts_at).toBe("2026-12-21T23:30:00Z");
  });

  it("estimates speaking time", () => {
    expect(speakingMinutes("")).toBe(0);
    expect(speakingMinutes("un deux trois")).toBe(1);
    expect(speakingMinutes(Array(1300).fill("mot").join(" "))).toBe(10);
  });

  it("keeps each direction to its own statuses", () => {
    expect(statusesFor("incoming")).toContain("under_review");
    expect(statusesFor("incoming")).not.toContain("sent");
    expect(statusesFor("outgoing")).toContain("sent");
    expect(statusesFor("outgoing")).not.toContain("received");
  });

  it("opens planning from the Essential package", () => {
    expect(isAdminRoute({ packageId: "essential" } as const, "/app/planning")).toBe(true);
    expect(isAdminRoute({ packageId: "entry" } as const, "/app/planning")).toBe(false);
    expect(isAdminRoute({ packageId: "network" } as const, "/app/planning/00000000-0000-4000-8000-000000000001")).toBe(true);
    expect(isAdminRoute({ packageId: "network" } as const, "/app/planning/drafts")).toBe(false);
  });
});

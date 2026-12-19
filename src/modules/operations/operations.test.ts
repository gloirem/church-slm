import { describe, expect, it } from "vitest";
import { isAdminRoute } from "@/modules/admin/sections";
import { oneOf, SERVICE_ROLES, zonedInstant } from "./model";

describe("operations helpers", () => {
  it("turns a date and time of the church's clock into an instant", () => {
    expect(zonedInstant("2027-01-03", "09:00", "Africa/Lubumbashi")).toBe("2027-01-03T07:00:00.000Z");
    expect(zonedInstant("2027-01-03", "00:30", "Africa/Lubumbashi")).toBe("2027-01-02T22:30:00.000Z");
    expect(zonedInstant("2027-07-01", "09:00", "Europe/Paris")).toBe("2027-07-01T07:00:00.000Z");
    expect(zonedInstant("2027-01-03", "09:00", "UTC")).toBe("2027-01-03T09:00:00.000Z");
    expect(zonedInstant("03/01/2027", "09:00", "UTC")).toBeNull();
    expect(zonedInstant("2027-01-03", "9h", "UTC")).toBeNull();
  });

  it("falls back for a value outside a list", () => {
    expect(oneOf(SERVICE_ROLES, "usher", "other")).toBe("usher");
    expect(oneOf(SERVICE_ROLES, "boss", "other")).toBe("other");
  });

  it("knows the operations screens below attendance", () => {
    const church = { packageId: "network" } as const;
    for (const tool of ["volunteers", "facilities", "tasks", "dashboard"]) expect(isAdminRoute(church, `/app/attendance/${tool}`)).toBe(true);
    expect(isAdminRoute(church, "/app/attendance/settings")).toBe(false);
    expect(isAdminRoute(church, "/app/reading/volunteers")).toBe(false);
  });
});

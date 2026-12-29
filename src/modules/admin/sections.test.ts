import { describe, expect, it } from "vitest";
import { getAdminSections, isAdminRoute, sectionsForUser, splitForBottomNav } from "./sections";

const keys = (packageId: "entry" | "essential" | "growth") =>
  getAdminSections({ packageId }).map((section) => section.key);

describe("workspace navigation", () => {
  it("shows only the sections of the church's package", () => {
    expect(keys("entry")).toEqual(["dashboard", "members", "celebrations", "visitors", "reading", "attendance", "adminAccounts", "adminRoles", "adminChurches", "adminSettings", "adminAppearance", "adminBin"]);
    expect(keys("essential")).not.toContain("academy");
    expect(keys("growth")).toEqual(expect.arrayContaining(["academy", "care", "finance", "reports"]));
  });

  it("keeps the mobile bottom navigation to four items plus More", () => {
    const growth = splitForBottomNav(getAdminSections({ packageId: "growth" }));
    expect(growth.primary.map((section) => section.key)).toEqual(["dashboard", "members", "reading", "care"]);
    expect(growth.more.length).toBeGreaterThan(0);

    const entry = splitForBottomNav(getAdminSections({ packageId: "entry" }));
    expect(entry.primary.map((section) => section.key)).toEqual(["dashboard", "members", "reading", "attendance"]);
    expect(entry.more.map((section) => section.key)).toEqual(["celebrations", "visitors", "adminAccounts", "adminRoles", "adminChurches", "adminSettings", "adminAppearance", "adminBin"]);
  });

  it("shows each person only the entries their roles open", () => {
    const all = getAdminSections({ packageId: "network" });
    const keysFor = (held: string[], department = false) => sectionsForUser(all, new Set(held), department).map((section) => section.key);
    expect(keysFor([])).toEqual(["dashboard"]);
    const teamMember = keysFor(["facilities.book"], true);
    expect(teamMember).toEqual(expect.arrayContaining(["dashboard", "attendance", "ministries"]));
    expect(teamMember).not.toContain("members");
    expect(teamMember).not.toContain("website");
    const finance = keysFor(["finance.view", "finance.enter"]);
    expect(finance).toContain("finance");
    expect(finance).not.toContain("interviews");
    const pastor = keysFor(["persons.view", "care.interviews.all", "care.appointments.manage"]);
    expect(pastor).toEqual(expect.arrayContaining(["members", "interviews", "celebrations"]));
    expect(keysFor(["cms.view"])).toContain("website");
  });

  it("has no website manager when the church's website is elsewhere", () => {
    const church = { packageId: "growth" as const, externalSite: "https://site.example/" };
    expect(getAdminSections(church).map((section) => section.key)).not.toContain("website");
    expect(isAdminRoute(church, "/app/website")).toBe(false);
    expect(isAdminRoute(church, "/app/website/announcements")).toBe(false);
    expect(isAdminRoute(church, "/app/events")).toBe(true);
  });

  it("recognises only routes that exist for the church", () => {
    expect(isAdminRoute({ packageId: "growth" }, "/app")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/academy")).toBe(true);
    expect(isAdminRoute({ packageId: "essential" }, "/app/academy")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/more")).toBe(true);
    for (const page of ["/app/admin", "/app/admin/roles", "/app/admin/churches", "/app/admin/settings"]) expect(isAdminRoute({ packageId: "entry" }, page)).toBe(true);
    expect(isAdminRoute({ packageId: "entry" }, "/app/admin/unknown")).toBe(false);
    for (const tool of ["dashboard", "devotionals", "formation", "messages"]) expect(isAdminRoute({ packageId: "growth" }, `/app/reading/${tool}`)).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/reading/unknown")).toBe(false);
    for (const tool of ["income", "grid", "team", "giving", "requests", "recurring", "transfers", "reconciliation", "budget", "projects", "reports", "closing", "audit", "entries", "import"]) expect(isAdminRoute({ packageId: "growth" }, `/app/finance/${tool}`)).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/finance/unknown")).toBe(false);
    const asset = "/app/assets/0b9f6c1e-2f0d-4c36-9f0e-3a8a5f1f2d11";
    for (const page of ["/app/assets", "/app/assets/new", "/app/assets/export", asset, `${asset}/work`, `${asset}/sheet`, "/app/activities/new", "/app/activities/file", "/app/finance/reports/file", "/app/admin/settings/backup", "/app/care/appointments/needs", "/app/care/appointments/entrusted"]) expect(isAdminRoute({ packageId: "growth" }, page)).toBe(true);
    for (const page of ["/app/assets/unknown", `${asset}/unknown`, "/app/assets/work"]) expect(isAdminRoute({ packageId: "growth" }, page)).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/care/messages")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/care/appointments/new")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/care/appointments/0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/care/appointments/other")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/import")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/members/celebrations")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/unknown")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/members/123")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/members/new")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/members/0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/members/0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d/edit")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/members/0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d/delete")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/visitors/new")).toBe(true);
    expect(isAdminRoute({ packageId: "growth" }, "/app/visitors/0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d/edit")).toBe(false);
    expect(isAdminRoute({ packageId: "growth" }, "/app/attendance/new")).toBe(false);
  });
});

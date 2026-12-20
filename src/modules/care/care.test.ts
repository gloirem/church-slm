import { describe, expect, it } from "vitest";
import { isAdminRoute } from "@/modules/admin/sections";
import { slotLabel, weekdayName } from "./format";
import { parseCareTotals, parseCaseFile } from "./model";

describe("pastoral care helpers", () => {
  it("reads a case file and refuses anything that is not one", () => {
    expect(parseCaseFile(null)).toBeNull();
    expect(parseCaseFile({ case: { id: "x" } })).toBeNull();
    const file = parseCaseFile({
      case: { id: "c1", reference: "PC-00001", branch_id: "b", category: "grief", classification: "confidential", status: "open", lead_profile_id: "u1", opened_at: "2026-12-20T08:00:00Z" },
      person: { first_name: "Aline", last_name: "Kabeya" },
      is_lead: true,
      notes_visible: true,
      notes: [{ id: "n1", kind: "consultation", body: "…", author_id: "u1", created_at: "2026-12-20T08:10:00Z" }, "junk"],
      access: [{ profile_id: "u2" }, {}],
      events: [{ action: "viewed", actor_profile_id: "u1", occurred_at: "2026-12-20T08:11:00Z" }],
    });
    expect(file).toMatchObject({ reference: "PC-00001", person: "KABEYA Aline", isLead: true, access: ["u2"] });
    expect(file?.notes).toHaveLength(2);
    expect(file?.events[0]).toMatchObject({ action: "viewed", detail: null });
  });

  it("hides the notes flag unless the database says so", () => {
    const file = parseCaseFile({ case: { id: "c1", reference: "PC-00002" }, notes_visible: "yes", is_lead: 1 });
    expect(file?.notesVisible).toBe(false);
    expect(file?.isLead).toBe(false);
  });

  it("formats a slot in the church's clock and names weekdays", () => {
    expect(slotLabel("2026-12-26T07:00:00Z", "2026-12-26T08:00:00Z", "en", "Africa/Lubumbashi")).toContain("09:00");
    expect(weekdayName(0, "en")).toBe("Sunday");
    expect(weekdayName(6, "fr")).toBe("samedi");
  });

  it("knows the care routes", () => {
    const church = { packageId: "network" } as const;
    expect(isAdminRoute(church, "/app/care")).toBe(true);
    expect(isAdminRoute(church, "/app/care/00000000-0000-4000-8000-000000000001")).toBe(true);
    expect(isAdminRoute(church, "/app/care/cases")).toBe(false);
    expect(isAdminRoute(church, "/app/care/discipleship")).toBe(true);
    expect(isAdminRoute(church, "/app/care/groups")).toBe(true);
    expect(isAdminRoute(church, "/app/attendance/groups")).toBe(false);
    expect(isAdminRoute({ packageId: "entry" } as const, "/app/care")).toBe(false);
  });

  it("lets only numbers and months through the totals", () => {
    const totals = parseCareTotals({ cases_open: 3, prayer_pending: "7", reminders_open: -2, groups: 2.9, names: ["Aline"], trend: [{ month: "2026-12", opened: 2, resolved: 1 }, { month: "Aline", opened: 9 }] });
    expect(totals.cases_open).toBe(3);
    expect(totals.prayer_pending).toBe(0);
    expect(totals.reminders_open).toBe(0);
    expect(totals.groups).toBe(2);
    expect(totals.trend).toEqual([{ month: "2026-12", opened: 2, resolved: 1 }]);
    expect(JSON.stringify(totals)).not.toContain("Aline");
  });
});

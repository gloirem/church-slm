import { describe, expect, it } from "vitest";
import { isAdminRoute } from "@/modules/admin/sections";
import { agendaText, groupByDay, speakingMinutes, statusesFor, callFile, sortCalls, speakerNames, overlaps, nextInvitationSteps, nextSlotSteps, sundaysFrom } from "./model";
import { addDays } from "@/modules/activities/model";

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

describe("the agenda as a message", () => {
  const rows = [
    { starts_at: "2027-01-04T08:00:00Z", ends_at: "2027-01-04T09:00:00Z", title: "Conseil", place: "Bureau", is_private: false, source: "entry" },
    { starts_at: "2027-01-04T10:00:00Z", ends_at: "2027-01-04T11:00:00Z", title: "Médecin", place: "Clinique", is_private: true, source: "entry" },
    { starts_at: "2027-01-05T10:00:00Z", ends_at: "2027-01-05T11:00:00Z", title: null, place: null, is_private: true, source: "counselling" },
    { starts_at: "2027-01-20T10:00:00Z", ends_at: "2027-01-20T11:00:00Z", title: "Voyage", place: null, is_private: false, source: "entry" },
  ];
  const base = { title: "Agenda", busy: "Occupé", none: "Rien", allDay: "Toute la journée", locale: "fr", timeZone: "Africa/Lubumbashi", from: "2027-01-04", to: "2027-01-10" };
  it("never says what is private, and stays within the days chosen", () => {
    const text = agendaText(rows, { ...base, busyOnly: false });
    expect(text).toContain("• 10:00 – 11:00 : Conseil, Bureau");
    expect(text).not.toMatch(/Médecin|Clinique|Voyage/);
    expect(text.match(/Occupé/g)).toHaveLength(2);
  });
  it("says only busy when asked, and says so when nothing is planned", () => {
    expect(agendaText(rows, { ...base, busyOnly: true })).not.toContain("Conseil");
    expect(agendaText([], { ...base, busyOnly: false })).toBe("Agenda\n\nRien");
  });
});

describe("people to call back", () => {
  const row = { id: "1", person_id: null, name: "Maman Test", phone: "0990 000 000", reason: null, call_on: "2027-01-05", call_at: "15:30:00", done_at: null };
  it("puts the forgotten first and keeps the calls made apart", () => {
    const sorted = sortCalls([{ ...row, id: "a", call_on: "2027-01-06" }, row, { ...row, id: "b", call_on: "2027-01-04" }, { ...row, id: "c", done_at: "2027-01-03T10:00:00Z" }], "2027-01-05");
    expect([sorted.late, sorted.today, sorted.later, sorted.done].map((list) => list.map((entry) => entry.id))).toEqual([["b"], ["1"], ["a"], ["c"]]);
  });
  it("writes a reminder that rings on the phone", () => {
    const file = callFile(row, "Appeler Maman Test, prière");
    expect(file).toContain("DTSTART:20270105T153000");
    expect(file).toContain("SUMMARY:Appeler Maman Test\\, prière");
    expect(file).toContain("BEGIN:VALARM");
    expect(callFile({ ...row, call_at: null }, "x")).toContain("DTSTART:20270105T090000");
  });
  it("reads several speakers from one box", () => {
    expect(speakerNames("Pasteur A, Pasteur B\n Pasteur A ;")).toEqual(["Pasteur A", "Pasteur B"]);
  });
});

describe("the preaching, simply", () => {
  it("offers the coming Sundays, today included", () => {
    expect(sundaysFrom("2026-12-30", 3, addDays)).toEqual(["2027-01-03", "2027-01-10", "2027-01-17"]);
    expect(sundaysFrom("2027-01-03", 1, addDays)).toEqual(["2027-01-03"]);
  });
  it("offers only the next useful step", () => {
    expect(nextSlotSteps("planned", false)).toEqual(["confirmed", "cancelled"]);
    expect(nextSlotSteps("confirmed", false)).toEqual(["cancelled"]);
    expect(nextSlotSteps("confirmed", true)).toEqual(["done", "cancelled"]);
    expect(nextSlotSteps("cancelled", false)).toEqual(["planned"]);
    for (const direction of ["incoming", "outgoing"]) for (const status of statusesFor(direction)) for (const step of nextInvitationSteps(direction, status)) expect(statusesFor(direction)).toContain(step);
    expect(nextInvitationSteps("outgoing", "draft")).toEqual(["sent"]);
    expect(nextInvitationSteps("incoming", "declined")).toEqual([]);
  });
});

it("says when the hour is already taken", () => {
  const taken = [{ from: "2026-12-31T14:00", to: "2026-12-31T15:00", text: "Réunion" }];
  expect(overlaps(taken, "2026-12-31", "14:30", "16:00")).toHaveLength(1);
  expect(overlaps(taken, "2026-12-31", "15:00", "16:00")).toHaveLength(0);
  expect(overlaps(taken, "2026-12-31", "", "")).toHaveLength(0);
});

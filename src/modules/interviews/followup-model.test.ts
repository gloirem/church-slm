import { describe, expect, it } from "vitest";
import { isLate, nudge, personValue, sortAssignments } from "./followup-model";

const row = (id: string, status: string, due_on: string | null, created_at = "2027-01-01") => ({ id, status, due_on, created_at });

describe("follow-ups entrusted", () => {
  it("is late only while open and after its day", () => {
    expect(isLate(row("a", "open", "2027-01-09"), "2027-01-10")).toBe(true);
    expect(isLate(row("a", "open", "2027-01-10"), "2027-01-10")).toBe(false);
    expect(isLate(row("a", "done", "2027-01-09"), "2027-01-10")).toBe(false);
    expect(isLate(row("a", "open", null), "2027-01-10")).toBe(false);
  });
  it("puts late first, then handed back, then open by date, then the closed ones", () => {
    const rows = [row("closed", "done", null), row("none", "open", null), row("soon", "open", "2027-01-12"), row("back", "returned", null), row("late", "open", "2027-01-02")];
    expect(sortAssignments(rows, "2027-01-10").map((entry) => entry.id)).toEqual(["late", "back", "soon", "none", "closed"]);
  });
  it("names a person of the register by id and a visitor by name", () => {
    expect(personValue({ person_id: "1", external_name: null })).toBe("m:1");
    expect(personValue({ person_id: null, external_name: "Jean" })).toBe("x:Jean");
  });
  it("sends a reminder that says nothing of the person followed", () => {
    expect(nudge("Marie", "https://x/me/entrusted")).toBe("Bonjour Marie, un suivi vous attend dans l’application de l’église : https://x/me/entrusted");
  });
});

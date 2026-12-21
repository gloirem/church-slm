import { describe, expect, it } from "vitest";
import { interviewNumber, readSheet, sheetFromForm } from "./model";

describe("the interview sheet", () => {
  it("keeps the known boxes and the allowed ticks only", () => {
    const form = new FormData();
    form.set("sheet_lieu", " Bureau pastoral ");
    form.set("sheet_demande", "Prière pour la famille");
    form.set("sheet_unknown", "x");
    form.append("sheet_suite", "Nouveau rendez-vous");
    form.append("sheet_suite", "Pas dans la liste");
    form.append("sheet_orientation", "Aucune");
    expect(sheetFromForm(form)).toEqual({ lieu: "Bureau pastoral", demande: "Prière pour la famille", orientation: ["Aucune"], suite: ["Nouveau rendez-vous"] });
  });

  it("opens a 7.5 sheet as it was, without its save stamp", () => {
    expect(readSheet({ lieu: "Domicile", points: "Revoir", suite: ["Clôturé"], majLe: "2026-11-02T10:00:00Z" })).toEqual({ lieu: "Domicile", points: "Revoir", suite: ["Clôturé"] });
    expect(readSheet(null)).toEqual({});
  });
});

describe("interview numbers", () => {
  const row = (id: string, person: string | null, name: string | null, on: string) => ({ id, person_id: person, external_name: name, interview_on: on, interview_time: null, created_at: `${on}T10:00:00Z` });
  const rows = [row("a", "p1", null, "2026-10-01"), row("b", "p1", null, "2026-11-01"), row("c", "p1", null, "2026-12-01"), row("d", null, "Jean", "2026-11-15"), row("e", null, " jean ", "2026-12-10")];

  it("counts earlier interviews with the same person and gives the last one", () => {
    expect(interviewNumber(rows[2], rows)).toMatchObject({ number: 3, previous: { id: "b" } });
    expect(interviewNumber(rows[0], rows)).toMatchObject({ number: 1, previous: null });
  });

  it("matches people outside the church by name", () => {
    expect(interviewNumber(rows[4], rows)).toMatchObject({ number: 2, previous: { id: "d" } });
  });
});

describe("7.5's formats", async () => {
  const { fdate, sheetName } = await import("./model");
  it("writes dates and names as 7.5 does", () => {
    expect(fdate("2026-11-02")).toBe("2 nov. 2026");
    expect(fdate(null)).toBe("");
    expect(sheetName({ first_name: "Josué", last_name: "Kalala", other_names: "Mbuyi" }, null)).toBe("Josué Kalala Mbuyi");
    expect(sheetName(null, "Visiteur")).toBe("Visiteur");
  });
});

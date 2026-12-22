import { describe, expect, it } from "vitest";
import { asksActivity, withWork } from "./model";

describe("work on the member form", () => {
  it("asks the activity only for a liberal profession, an entrepreneur or someone without a job", () => {
    expect(["liberale", "entrepreneur", "sans_emploi"].every(asksActivity)).toBe(true);
    expect(["salarie", "etudiant", "", null].some(asksActivity)).toBe(false);
  });

  it("writes the answers and keeps the other extra fields", () => {
    expect(withWork({ quartier: "Kasulo" }, { situation_pro: "entrepreneur", profession: null, activite: " Boutique Grâce " })).toEqual({
      quartier: "Kasulo",
      situation_pro: "entrepreneur",
      activite: "Boutique Grâce",
    });
  });

  it("drops the activity when the situation no longer asks for it, and empty answers", () => {
    expect(
      withWork({ situation_pro: "sans_emploi", activite: "Petit commerce", profession: "Maçon" }, { situation_pro: "salarie", profession: "", activite: "Petit commerce" }),
    ).toEqual({ situation_pro: "salarie" });
  });

  it("starts from nothing when the record has no extra fields", () => {
    expect(withWork(null, { situation_pro: null, profession: "Infirmier", activite: null })).toEqual({ profession: "Infirmier" });
  });
});

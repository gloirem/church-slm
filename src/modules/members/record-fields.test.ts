import { describe, expect, it } from "vitest";
import { familyName, readChildren, recordProblems, sameName, withFormFields } from "./record-fields";

describe("full member form", () => {
  it("keeps the answers that were not on the form, and removes one left empty", () => {
    const next = withFormFields({ type_mariage: "Civil", fonction: "Chantre", profession: "Médecin" }, { cf_fonction: " ", cf_affermissement: "Oui", cf_profession: "x", cf_autre: "y" }, ["type_mariage", "fonction", "affermissement", "profession"]);
    expect(next).toEqual({ type_mariage: "Civil", affermissement: "Oui", profession: "Médecin" });
  });
  it("reads the children, with the parent's surname when none is given", () => {
    expect(readChildren({ child_0_first: "Light", child_0_last: "", child_0_gender: "female", child_0_born: "2016-09-12", child_3_first: " " }, "KON")).toEqual([{ first: "Light", last: "KON", other: null, gender: "female", born: "2016-09-12" }]);
  });
  it("refuses wrong dates and numbers before anything is saved", () => {
    const form = { baptized_on: "2030-01-01", cf_nb_enfants: "deux", child_0_first: "", child_0_born: "2020-01-01" };
    expect(recordProblems(form, [{ key: "nb_enfants", type: "number" }], "2026-12-28")).toEqual({ baptized_on: "dateInvalid", cf_nb_enfants: "numberInvalid", child_0_first: "required" });
    expect(recordProblems({ baptized_on: "", cf_nb_enfants: "0" }, [{ key: "nb_enfants", type: "number" }], "2026-12-28")).toEqual({});
  });
  it("names the family after the husband and compares names without accents", () => {
    expect(familyName({ last: "MBAYA", other: "K.", first: "Serge" })).toBe("Famille MBAYA K. Serge");
    expect(sameName("Éliane", "ELIANE")).toBe(true);
    expect(sameName("", "")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { coherenceProblems, joinPhones } from "./coherence";

const TODAY = "2026-12-28";
const good = { last_name: "KALALA", other_names: "Mbuyi", first_name: "Jean-Paul", gender: "male", date_of_birth: "1990-05-01", joined_on: "2020-01-01", baptized_on: "2008-06-01", married_on: "2015-01-01", cf_etat_civil: "Marié(e)", cf_nb_enfants: "2", spouse_last: "Ngoy", spouse_other: "Ilunga", spouse_first: "Anne" };

describe("the member form", () => {
  it("accepts a complete record", () => expect(coherenceProblems(good, TODAY, true)).toEqual({}));
  it("refuses what cannot be", () => {
    const wrong = (values: Record<string, string>) => coherenceProblems({ ...good, ...values }, TODAY, true);
    expect(wrong({ first_name: "Jean2" })).toEqual({ first_name: "nameLetters" });
    expect(wrong({ last_name: "K" })).toEqual({ last_name: "nameShort" });
    expect(wrong({ joined_on: "1989-01-01" })).toEqual({ joined_on: "beforeBirth" });
    expect(wrong({ baptized_on: "1992-01-01" })).toEqual({ baptized_on: "baptismAge" });
    expect(wrong({ married_on: "2000-01-01" })).toEqual({ married_on: "tooYoungToMarry" });
    expect(wrong({ date_of_birth: "2015-01-01", baptized_on: "", married_on: "" })).toEqual({ cf_etat_civil: "tooYoungToMarry" });
    expect(wrong({ cf_nb_enfants: "1", child_0_first: "A", child_1_first: "B" })).toEqual({ cf_nb_enfants: "childrenCount" });
    expect(wrong({ phone: "+243 97 000 00 01", cf_tel_conjoint: "+243970000001" })).toEqual({ cf_tel_conjoint: "samePhone" });
  });
  it("asks a married person for the spouse and the children, only where the whole form is used", () => {
    const missing = { ...good, spouse_first: "", cf_nb_enfants: "", other_names: "" };
    expect(coherenceProblems(missing, TODAY, true)).toEqual({ other_names: "required", spouse_first: "required", cf_nb_enfants: "required" });
    expect(coherenceProblems(missing, TODAY, false)).toEqual({});
    // The spouse is already on file: the form does not ask again.
    const { spouse_first: _a, spouse_last: _b, spouse_other: _c, ...onFile } = good;
    void [_a, _b, _c];
    expect(coherenceProblems(onFile, TODAY, true)).toEqual({});
  });
});

describe("telephone numbers", () => {
  it("writes them the same way and refuses those that do not fit the country", () => {
    expect(joinPhones({ phone: "0970000001", phone_country: "CD", phone_before: "" }).form.phone).toBe("+243 97 000 00 01");
    expect(joinPhones({ phone: "123", phone_country: "CD", phone_before: "" }).problems).toEqual({ phone: "phoneCountry" });
  });
  it("keeps an old number that nobody touched, even an odd one", () => {
    expect(joinPhones({ phone: "970000001", phone_country: "CD", phone_before: "+243970000001" }).form.phone).toBe("+243970000001");
    expect(joinPhones({ phone: "555", phone_country: "CD", phone_before: "+243555" })).toMatchObject({ form: { phone: "+243555" }, problems: {} });
  });
});

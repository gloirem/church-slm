import { describe, expect, it } from "vitest";
import { daysToBirthday, extract, facet, isChosen, matches, missingFamilies, optionsOf, PRESETS, readQuery, statistics, toggle, EMPTY_QUERY, type Person, type PeopleQuery } from "./people";

const TODAY = "2026-12-28";
let id = 0;
const person = (values: Partial<Person>, fields: Record<string, string> = {}): Person => ({
  id: `p${(id += 1)}`, member: null, number: null, state: "active", last: "Nom", other: null, first: "Prénom", gender: "male", born: null, phone: null, email: null, address: null, branch: "Central", branchId: "b1",
  joined: null, married: null, baptized: null, household: null, family: null, familyRole: null, spouse: null, spouseId: null, children: 0, childNames: [], departments: [], photo: false, card: null, missing: [], ...values, fields,
});
const choir = [{ id: "d1", name: "Chorale", duty: "Chantre", role: "member" }];
const paul = person({ last: "KALALA", first: "Paul", born: "1990-01-05", joined: "2020-05-01", departments: choir }, { etat_civil: "Marié(e)", profession: "Ingénieur", ville: "Kolwezi" });
const anne = person({ last: "NGOY", first: "Anne", gender: "female", born: "2010-12-28" }, { etat_civil: "Célibataire", profession: "ingenieur" });
const unknown = person({ last: "ILUNGA", first: "Jean" }, { etat_civil: "Célibataire" });
const people = [paul, anne, unknown];
const names = (list: Person[]) => list.map((row) => row.last);

describe("extractions", () => {
  it("keeps apart the people whose age is unknown", () => {
    const men = PRESETS.find((preset) => preset.key === "men")!.query(TODAY);
    const result = extract(people, men, TODAY);
    expect(names(result.found)).toEqual(["KALALA"]);
    expect(names(result.unsure)).toEqual(["ILUNGA"]);
  });
  it("wants every criterion and at least one case", () => {
    const query: PeopleQuery = { base: [{ f: "profession", op: "exact", v: "ingénieur" }], groups: [[{ f: "age", op: "max", v: "18" }], [{ f: "department", op: "has", v: "Chorale" }]] };
    expect(names(extract(people, query, TODAY).found)).toEqual(["KALALA", "NGOY"]);
    expect(matches(unknown, query, TODAY)).toBe(false);
  });
  it("counts the days to a birthday, today included, and 29 February", () => {
    expect(daysToBirthday("2010-12-28", TODAY)).toBe(0);
    expect(daysToBirthday("1990-01-05", TODAY)).toBe(8);
    expect(daysToBirthday("2000-02-29", TODAY)).toBe(63);
  });
  it("reads only what it understands", () => {
    expect(readQuery("not json")).toEqual(EMPTY_QUERY);
    expect(readQuery({ base: [{ f: "password", op: "is", v: "x" }, { f: "age", op: "contains", v: "1" }, { f: "age", op: "between", v: 3, w: 5, x: 1 }], groups: [[], [{ f: "constructor", op: "is" }]] })).toEqual({ base: [{ f: "age", op: "between", v: "3", w: "5" }], groups: [] });
  });
});

describe("quick filters", () => {
  it("counts answers whatever their spelling, and who gave none", () => {
    expect(facet(people, EMPTY_QUERY, "profession", TODAY)).toEqual({ values: [{ value: "Ingénieur", count: 2 }], none: 1 });
  });
  it("turns two answers of one criterion into alternatives, and back", () => {
    const one = toggle(EMPTY_QUERY, "etat_civil", "Marié(e)");
    expect(one.base).toHaveLength(1);
    const two = toggle(one, "etat_civil", "Célibataire");
    expect(two).toMatchObject({ base: [], groups: [[{ v: "Marié(e)" }], [{ v: "Célibataire" }]] });
    expect(extract(people, two, TODAY).found).toHaveLength(3);
    expect(isChosen(two, "etat_civil", "Marié(e)")).toBe(true);
    expect(toggle(two, "etat_civil", "Marié(e)")).toEqual({ base: [{ f: "etat_civil", op: "is", v: "Célibataire" }], groups: [] });
    expect(toggle(one, "etat_civil", "Marié(e)")).toEqual(EMPTY_QUERY);
  });
  it("offers the churches on file, and candidates only when there are some", () => {
    expect(optionsOf("branch", people, TODAY)).toEqual(["Central"]);
    expect(optionsOf("state", people, TODAY)).not.toContain("candidate");
  });
});

describe("statistics", () => {
  it("leaves out who moved away or died, and puts unknown years last", () => {
    const { total, tallies } = statistics([...people, person({ state: "deceased" }), person({ state: "moved" })], TODAY);
    expect(total).toBe(3);
    expect(tallies.joinYear).toEqual([{ value: "2020", count: 1 }, { value: "", count: 2 }]);
    expect(tallies.band).toEqual([{ value: "young", count: 1 }, { value: "adult", count: 1 }, { value: "unknown", count: 1 }]);
    expect(tallies.department).toEqual([{ value: "", count: 2 }, { value: "Chorale", count: 1 }]);
  });
});

describe("missing families", () => {
  const married = { etat_civil: "Marié(e)" };
  it("names the family after the husband and puts the wife in it", () => {
    const man = person({ last: "Kalala", other: "Mbuyi", first: "Paul" }, married);
    const wife = person({ last: "Ngoy", first: "Anne", gender: "female", spouse: "Paul KALALA Mbuyi" }, married);
    expect(missingFamilies([wife, man])).toEqual([{ household: null, name: "Famille KALALA Mbuyi Paul", branch: "b1", people: [{ id: man.id, role: "head", label: "Kalala Mbuyi Paul" }, { id: wife.id, role: "spouse", label: "Ngoy Anne" }] }]);
  });
  it("joins the husband whose first name is spelled differently, not a mere namesake", () => {
    const man = person({ last: "Masela", other: "Mata", first: "Reagen" }, married);
    expect(missingFamilies([man, person({ gender: "female", last: "K", spouse: "Masela Mata Reagan" }, married)])).toHaveLength(1);
    const other = person({ last: "Kalonji", other: "Kalonji", first: "Richard" }, married);
    expect(missingFamilies([other, person({ gender: "female", last: "M", spouse: "Kalonji" }, married)])).toHaveLength(2);
  });
  it("adds a husband to the family his wife already has", () => {
    const wife = person({ last: "Ngoy", first: "Anne", gender: "female", household: "h1", family: "Famille Paul", spouse: "Kalala Paul" }, married);
    const man = person({ last: "Kalala", first: "Paul" }, married);
    expect(missingFamilies([wife, man])).toEqual([{ household: "h1", name: "Famille Paul", branch: "b1", people: [{ id: man.id, role: "head", label: "Kalala Paul" }] }]);
  });
  it("creates nothing for single people or for those who have a family", () => {
    expect(missingFamilies([person({}, { etat_civil: "Célibataire" }), person({ household: "h" }, married)])).toEqual([]);
  });
});

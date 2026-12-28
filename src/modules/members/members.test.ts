import { describe, expect, it } from "vitest";
import { directoryHref, displayName, isFiltered, isMembersRoute, pageCount, parseDirectoryQuery } from "./model";
import { memberStatusSchema, memberTransferSchema, registerMemberSchema, updateMemberSchema } from "./schemas";

const BRANCH = "0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d";
const base = { first_name: " Test ", last_name: "Exemple", branch_id: BRANCH, status: "active" };
const errorsOf = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]));

describe("member registration form", () => {
  it("accepts the minimum, trims names and turns empty fields into null", () => {
    const parsed = registerMemberSchema.parse({ ...base, phone: "", email: "", gender: "", joined_on: "" });
    expect(parsed).toMatchObject({ first_name: "Test", last_name: "Exemple", phone: null, email: null, gender: null, joined_on: null, confirm_new: false });
  });

  it("requires both names, a branch and a known status", () => {
    const result = registerMemberSchema.safeParse({ first_name: " ", last_name: "", branch_id: "x", status: "vip" });
    expect(errorsOf(result)).toEqual({ first_name: "required", last_name: "required", branch_id: "optionInvalid", status: "optionInvalid" });
  });

  it("refuses a malformed phone, e-mail or date", () => {
    const result = registerMemberSchema.safeParse({ ...base, phone: "abc", email: "not-an-email", date_of_birth: "2026-02-31" });
    expect(errorsOf(result)).toEqual({ phone: "phoneInvalid", email: "emailInvalid", date_of_birth: "dateInvalid" });
  });

  it("refuses a first visit after the joining date (the database checks it too)", () => {
    const result = registerMemberSchema.safeParse({ ...base, joined_on: "2026-01-10", first_visit_on: "2026-02-01" });
    expect(errorsOf(result)).toEqual({ first_visit_on: "endBeforeStart" });
    expect(registerMemberSchema.safeParse({ ...base, joined_on: "2026-02-01", first_visit_on: "2026-01-10" }).success).toBe(true);
  });

  it("reads the confirmation that this is not a duplicate", () => {
    expect(registerMemberSchema.parse({ ...base, confirm_new: "on" }).confirm_new).toBe(true);
  });
});

describe("member edit, status and transfer forms", () => {
  it("does not let the edit form carry a status or a branch", () => {
    const parsed = updateMemberSchema.parse({ ...base, status: "deceased" });
    expect(parsed).not.toHaveProperty("status");
    expect(parsed).not.toHaveProperty("branch_id");
  });

  it("validates a status change", () => {
    expect(memberStatusSchema.parse({ status: "inactive", reason: " Parti ", effective_on: "" })).toEqual({ status: "inactive", reason: "Parti", effective_on: null });
    expect(memberStatusSchema.safeParse({ status: "" }).success).toBe(false);
  });

  it("validates a transfer", () => {
    expect(memberTransferSchema.safeParse({ branch_id: BRANCH }).success).toBe(true);
    expect(memberTransferSchema.safeParse({ branch_id: "B2" }).success).toBe(false);
  });
});

describe("member directory helpers", () => {
  it("writes the family name first, in capitals", () => {
    expect(displayName({ firstName: "Test", lastName: "Exemple", otherNames: "Autre" })).toBe("EXEMPLE Test (Autre)");
    expect(displayName({ firstName: "Test", lastName: "élan" })).toBe("ÉLAN Test");
  });

  it("reads filters from the address and ignores anything unknown", () => {
    expect(parseDirectoryQuery({ q: "  kab ", status: "active", branch: BRANCH, archived: "1", page: "3" })).toEqual({ search: "kab", status: "active", branchId: BRANCH, archived: true, joinedFrom: null, joinedTo: null, gender: null, ageMin: null, ageMax: null, fields: {}, records: null, department: null, page: 3 });
    expect(parseDirectoryQuery({ status: "vip", branch: "1 or 1=1", page: "-4", q: ["a", "b"] })).toEqual({ search: "a", status: null, branchId: null, archived: false, joinedFrom: null, joinedTo: null, gender: null, ageMin: null, ageMax: null, fields: {}, records: null, department: null, page: 1 });
  });

  it("combines several extra fields, and keeps links made with the former single one", () => {
    const query = parseDirectoryQuery({ f_profession: " infirmier, médecin ", f_etat_civil: "=Marié", "f_x;drop": "a", f_quartier: " , ", field: "qualification", value: "licence" });
    expect(query.fields).toEqual({ profession: "infirmier, médecin", etat_civil: "=Marié", qualification: "licence" });
    expect(parseDirectoryQuery(Object.fromEntries(new URLSearchParams(directoryHref(query, 1).split("?")[1]))).fields).toEqual(query.fields);
    expect([isFiltered(query), isFiltered(parseDirectoryQuery({ page: "4" }))]).toEqual([true, false]);
  });

  it("keeps the filters when paging", () => {
    expect(directoryHref(parseDirectoryQuery({ records: "incomplete", department: "none" }), 1)).toBe("/app/members?records=incomplete&department=none");
    expect(isFiltered(parseDirectoryQuery({ records: "x", department: "y" }))).toBe(false);
    const query = parseDirectoryQuery({ q: "kab", status: "active" });
    expect(directoryHref(query, 2)).toBe("/app/members?q=kab&status=active&page=2");
    expect(directoryHref(parseDirectoryQuery({}), 1)).toBe("/app/members");
  });

  it("counts pages of 25", () => {
    expect([0, 1, 25, 26, 51].map(pageCount)).toEqual([1, 1, 1, 2, 3]);
  });

  it("knows the routes of the module", () => {
    expect(isMembersRoute([])).toBe(true);
    expect(isMembersRoute(["new"])).toBe(true);
    expect(isMembersRoute([BRANCH])).toBe(true);
    expect(isMembersRoute([BRANCH, "edit"])).toBe(true);
    expect(isMembersRoute(["settings"])).toBe(false);
    expect(isMembersRoute(["households"])).toBe(true);
    expect(isMembersRoute(["households", "new"])).toBe(true);
    expect(isMembersRoute(["households", BRANCH])).toBe(true);
    expect(isMembersRoute(["households", BRANCH, "edit"])).toBe(false);
    expect(isMembersRoute([BRANCH, "edit", "x"])).toBe(false);
  });
});

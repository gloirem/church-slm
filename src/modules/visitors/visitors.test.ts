import { describe, expect, it } from "vitest";
import { daysUntil, parseVisitorQuery, stageName, visitorsHref } from "./model";
import { closeSchema, contactSchema, registerVisitorSchema, stageSchema } from "./schemas";

const ID = "0b1e7c5a-2f4d-4a6b-8c9d-1e2f3a4b5c6d";

describe("visitor forms", () => {
  it("accepts a visitor with only names and a branch", () => {
    const parsed = registerVisitorSchema.parse({ first_name: " Test ", last_name: "Exemple", branch_id: ID });
    expect(parsed).toMatchObject({ first_name: "Test", phone: null, source: null, assigned_profile_id: null, first_visit_on: null, confirm_new: false });
  });

  it("refuses missing names, a bad branch, a bad leader and a bad phone", () => {
    const result = registerVisitorSchema.safeParse({ first_name: "", last_name: " ", branch_id: "x", assigned_profile_id: "me", phone: "abc" });
    const errors = Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]));
    expect(errors).toEqual({ first_name: "required", last_name: "required", branch_id: "optionInvalid", assigned_profile_id: "optionInvalid", phone: "phoneInvalid" });
  });

  it("validates contacts, stage changes and closing", () => {
    expect(contactSchema.parse({ kind: "call", note: " ok ", contacted_on: "" })).toEqual({ kind: "call", note: "ok", contacted_on: null });
    expect(contactSchema.safeParse({ kind: "stage" }).success).toBe(false);
    expect(stageSchema.safeParse({ stage_id: "next" }).success).toBe(false);
    expect(closeSchema.safeParse({ outcome: "vanished" }).success).toBe(false);
    expect(closeSchema.parse({ outcome: "moved" })).toEqual({ outcome: "moved", note: null });
  });
});

describe("visitor helpers", () => {
  it("names a stage in the reader's language, then the other, then its code", () => {
    expect(stageName({ fr: "Première visite", en: "First visit" }, "en", "first_visit")).toBe("First visit");
    expect(stageName({ fr: "Première visite" }, "en", "first_visit")).toBe("Première visite");
    expect(stageName(null, "fr", "first_visit")).toBe("first_visit");
  });

  it("reads filters from the address and keeps them when paging", () => {
    const query = parseVisitorQuery({ q: " ka ", stage: ID, status: "closed", mine: "1", page: "2" });
    expect(query).toEqual({ search: "ka", stageId: ID, status: "closed", mine: true, page: 2 });
    expect(visitorsHref(query, 3)).toBe(`/app/visitors?q=ka&stage=${ID}&status=closed&mine=1&page=3`);
    expect(parseVisitorQuery({ status: "x", stage: "y" })).toEqual({ search: "", stageId: null, status: "open", mine: false, page: 1 });
    expect(visitorsHref(parseVisitorQuery({}), 1)).toBe("/app/visitors");
  });

  it("counts days to a due date", () => {
    expect(daysUntil("2026-12-21", "2026-12-19")).toBe(2);
    expect(daysUntil("2026-12-19", "2026-12-19")).toBe(0);
    expect(daysUntil("2026-11-30", "2026-12-19")).toBe(-19);
  });
});

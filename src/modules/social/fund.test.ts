import { describe, expect, it } from "vitest";
import { filterRegister, headingShares, missingOn, neverHelped, type PaidAid } from "./fund";

const aid = (over: Partial<PaidAid>): PaidAid => ({ id: "a", kind: "cash", heading: "medical", currency: "USD", amount: 100, status: "countersigned", paid_on: "2027-03-04", beneficiary_id: "p1", description: "Médicaments prescrits", ...over });

describe("social fund", () => {
  it("shares payments by heading, in dollars, the strongest first", () => {
    const aids = [aid({}), aid({ heading: "bereavement", amount: 690_000, currency: "CDF" }), aid({ amount: 50, status: "paid" }), aid({ amount: 999, status: "refused" }), aid({ amount: 40, paid_on: "2027-04-01" }), aid({ kind: "in_kind", amount: null, currency: null })];
    const cases = [{ id: "c1", type: "medical", opened_on: "2027-03-01" }, { id: "c2", type: "urgent", opened_on: "2027-03-02" }];
    const result = headingShares(aids, cases, new Map([["c2", "schooling"]]), "2027-03", 2300);
    expect(result.total).toBe(450);
    expect(result.count).toBe(3);
    expect(result.rows.map((row) => [row.heading, row.usd, row.count, row.requests, row.share])).toEqual([["bereavement", 300, 1, 0, 67], ["medical", 150, 2, 1, 33], ["schooling", 0, 0, 1, 0]]);
    expect(result.rows[1].average).toBe(75);
    expect(headingShares(aids, [], new Map(), "2027", 2300).total).toBe(490);
  });
  it("says what a payment lacks", () => {
    expect(missingOn({ beneficiary_id: null, description: "Aide" })).toEqual(["beneficiary", "description"]);
    expect(missingOn({ beneficiary_id: "p", description: "Dix lettre!" })).toEqual([]);
  });
  it("finds the people never helped", () => {
    const people = [{ id: "a", archived_at: null }, { id: "b", archived_at: null }, { id: "c", archived_at: null }, { id: "d", archived_at: "2027-01-01" }];
    expect(neverHelped(people, [{ beneficiary_id: "a", status: "paid" }, { beneficiary_id: "c", status: "granted" }], [{ beneficiary_id: "b", direction: "out" }]).map((row) => row.id)).toEqual(["c"]);
  });
  it("filters the register; what waits is shown whatever its month", () => {
    const line = (id: string, on: string, direction: "in" | "out", pending = false, incomplete = false) => ({ id, on, direction, currency: "USD", amount: 1, pending, incomplete });
    const lines = [line("1", "2027-03-01", "in"), line("2", "2027-03-09", "out", false, true), line("3", "2027-02-01", "in", true)];
    expect(filterRegister(lines, "all", "2027-03").map((row) => row.id)).toEqual(["2", "1"]);
    expect(filterRegister(lines, "pending", "2027-03").map((row) => row.id)).toEqual(["3"]);
    expect(filterRegister(lines, "fill", "2027-03").map((row) => row.id)).toEqual(["2"]);
    expect(filterRegister(lines, "in", "2027").length).toBe(2);
  });
});

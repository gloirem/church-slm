import { describe, expect, it } from "vitest";
import { daysUntil, storedFileName, workingDays } from "./model";

describe("hr model", () => {
  it("counts working days like the database", () => {
    // 2027-01-04 is a Monday.
    expect(workingDays("2027-01-04", "2027-01-08")).toBe(5);
    expect(workingDays("2027-01-04", "2027-01-10")).toBe(5);
    expect(workingDays("2027-01-04", "2027-01-10", [], true)).toBe(6);
    expect(workingDays("2027-01-04", "2027-01-08", ["2027-01-06"])).toBe(4);
    expect(workingDays("2027-01-08", "2027-01-04")).toBe(0);
  });
  it("makes stored file names the database accepts", () => {
    const pattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
    expect(storedFileName("Contrat signé (2027).PDF", "application/pdf")).toBe("Contrat-signe-2027-.pdf");
    expect(storedFileName("___", "image/png")).toBe("document.png");
    for (const name of ["Contrat signé (2027).PDF", "___", "photo d'identité.jpeg", "x".repeat(300)]) expect(storedFileName(name, "image/jpeg")).toMatch(pattern);
  });
  it("counts days until a date", () => {
    expect(daysUntil("2027-01-10", "2027-01-01")).toBe(9);
    expect(daysUntil("2026-12-31", "2027-01-01")).toBe(-1);
  });
});

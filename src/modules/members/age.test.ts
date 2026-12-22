import { describe, expect, it } from "vitest";
import { ageOn } from "./age";

describe("age", () => {
  it("counts whole years, birthday included", () => {
    expect(ageOn("1990-12-22", "2026-12-22")).toBe(36);
    expect(ageOn("1990-12-23", "2026-12-22")).toBe(35);
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
  });
});

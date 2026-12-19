import { describe, expect, it } from "vitest";
import { brandCssVars, checkBrandColour, contrastRatio, ensureReadableOnWhite } from "./theme";

describe("contrastRatio", () => {
  it("matches the figures documented for the default brand", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#24476B", "#FFFFFF")).toBeCloseTo(9.6, 1);
    expect(contrastRatio("#1C1A17", "#FAF8F5")).toBeCloseTo(16.38, 1);
  });
});

describe("brand theme", () => {
  it("keeps an accessible colour unchanged and derives hover and soft tints", () => {
    const vars = brandCssVars({ primary: "#24476b" });
    expect(vars["--brand-primary"]).toBe("#24476B");
    expect(contrastRatio(vars["--brand-primary-hover"], "#FFFFFF")).toBeGreaterThan(9.6);
    expect(contrastRatio(vars["--brand-primary"], vars["--brand-primary-soft"])).toBeGreaterThanOrEqual(4.5);
  });

  it("darkens a colour that fails AA with white text", () => {
    const fixed = ensureReadableOnWhite("#F2C94C");
    expect(fixed).not.toBe("#F2C94C");
    expect(contrastRatio(fixed!, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });

  it("ignores missing or invalid colours so the platform default applies", () => {
    expect(brandCssVars({})).toEqual({});
    expect(brandCssVars({ primary: "blue", accent: "#12" })).toEqual({});
  });
});

describe("checkBrandColour", () => {
  it("passes a colour that reaches AA with white text", () => {
    expect(checkBrandColour("#24476B")).toEqual({ ratio: 9.6, passes: true, applied: "#24476B" });
  });

  it("fails a light colour and reports the darkened shade the site would use", () => {
    const check = checkBrandColour("#F2C94C")!;
    expect(check.passes).toBe(false);
    expect(check.ratio).toBeLessThan(4.5);
    expect(contrastRatio(check.applied, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });

  it("sits exactly on the AA threshold", () => {
    expect(checkBrandColour("#767676")?.passes).toBe(true);
    expect(checkBrandColour("#777777")?.passes).toBe(false);
  });

  it("rejects anything that is not #RRGGBB", () => {
    for (const value of ["", "24476B", "#FFF", "blue", "#GGGGGG"]) expect(checkBrandColour(value)).toBeNull();
  });
});

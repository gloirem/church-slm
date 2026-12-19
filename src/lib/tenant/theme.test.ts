import { describe, expect, it } from "vitest";
import { brandCssVars, contrastRatio, ensureReadableOnWhite } from "./theme";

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

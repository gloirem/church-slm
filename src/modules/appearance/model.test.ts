import { describe, expect, it } from "vitest";
import { appearanceStyle, cleanSettings, contrast, lookFromColors } from "./model";

describe("a church's look", () => {
  it("keeps only well-formed settings", () => {
    expect(cleanSettings({ primary: "#8e1b2c", accent: "red", css: "body{}", chart: ["#123456", "x"], corners: "round" })).toEqual({
      primary: "#8E1B2C",
      chart: ["#123456"],
    });
  });

  it("takes a readable main colour and an accent of another hue from a logo", () => {
    // SLM's logo: navy ring, crimson letters, gold dove, brown bible.
    const look = lookFromColors(["#24476B", "#A61C33", "#D4B25E", "#4A2E22", "#3E9FA0"]);
    expect(look.primary).toBeDefined();
    expect(contrast(look.primary!, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(look.accent).not.toBe(look.primary);
    expect(look.chart).toHaveLength(5);
  });

  it("still makes a full palette from a single colour", () => {
    const look = lookFromColors(["#2E7D32"]);
    expect(look.chart).toHaveLength(5);
    expect(new Set(look.chart).size).toBe(5);
  });

  it("turns a look into CSS variables", () => {
    const style = appearanceStyle({ primary: "#8E1B2C", corners: "sharp", chart: ["#111111", "#222222"] });
    expect(style["--brand-primary"]).toBe("#8E1B2C");
    expect(style["--card-radius"]).toBe("6px");
    expect(style["--chart-3"]).toBe("#111111");
  });
});

describe("colours from SLM's logo", () => {
  it("prefers the clear navy or crimson over the dark brown of the Bible", () => {
    // Order and values as found in the logo by the browser (most used first).
    const look = lookFromColors(["#2F1D1A", "#D5DAD2", "#234054", "#75141C", "#506775", "#8C5054", "#C0B0AC", "#B08181"]);
    expect(["#234054", "#75141C"].map((c) => c.toUpperCase())).toContain(look.primary);
    expect(look.chart!.length).toBeGreaterThanOrEqual(4);
  });
});

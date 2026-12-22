import { describe, expect, it } from "vitest";
import { appearanceData, appearanceStyle, cleanSettings, contrast, fullLook, lookFromColors, LOOKS, lookPreset, signInLook, SIGN_IN_BACKGROUND } from "./model";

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

  it("draws the sign-in lines and button in the church's colours, visible on the dark page", () => {
    const navy = signInLook({ look: "classic" }, "navy");
    expect(navy.glow).toBe("#8E1B2C");
    const saved = signInLook({ primary: "#2E7D32", heroTo: "#1565C0", accent: "#F9A825" }, "navy");
    expect(saved.glow).toBe("#2E7D32");
    expect(saved.style["--auth-button"]).toContain("#2E7D32");
    for (const color of [...saved.upper, ...saved.lower, ...navy.upper, ...navy.lower]) {
      expect(contrast(color, SIGN_IN_BACKGROUND)).toBeGreaterThanOrEqual(3.2);
    }
    expect(contrast(saved.style["--auth-link"], SIGN_IN_BACKGROUND)).toBeGreaterThanOrEqual(7);
    // The lines keep the hue: a red stays red, it does not turn grey.
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(navy.upper[0].slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g + 40);
    expect(r).toBeGreaterThan(b + 40);
  });
});

describe("ready-made looks", () => {
  it("opens with Minuit until a church chooses, and keeps the church's own changes on top", () => {
    expect(fullLook({}).look).toBe("minuit");
    expect(appearanceData(fullLook({}))["data-look"]).toBe("minuit");
    expect(fullLook({ look: "ivoire", primary: "#123456" })).toEqual({ ...lookPreset("ivoire"), primary: "#123456" });
    expect(fullLook({ look: "classic" }, "navy").primary).toBe("#8E1B2C");
    expect(cleanSettings({ look: "neon", menu: "soft" })).toEqual({ menu: "soft" });
  });
  it("every look is readable: white on its buttons and banner, links on its cards", () => {
    for (const name of LOOKS) {
      const look = lookPreset(name, "navy");
      const style = appearanceStyle(look);
      expect(contrast(look.primary, "#FFFFFF"), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(style["--link"], name === "minuit" ? "#111A2C" : "#FFFFFF"), name).toBeGreaterThanOrEqual(4.5);
      expect(cleanSettings(look)).toEqual(look);
    }
  });
});

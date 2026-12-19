import { describe, expect, it } from "vitest";
import { createLocalizer, frenchSpacing, localize, toI18n } from "./i18n-text";

describe("localize", () => {
  it("returns the requested language when it exists", () => {
    expect(localize({ fr: "Bonjour", en: "Hello" }, "en")).toEqual({ text: "Hello", isFallback: false });
  });

  it("falls back to French when English is missing, and says so", () => {
    expect(localize({ fr: "Bonjour" }, "en")).toEqual({ text: "Bonjour", isFallback: true });
    expect(localize({ fr: "Bonjour", en: "   " }, "en")).toEqual({ text: "Bonjour", isFallback: true });
  });

  it("falls back to English when only English was written", () => {
    expect(localize({ en: "Hello" }, "fr")).toEqual({ text: "Hello", isFallback: true });
  });

  it("returns null for empty or malformed values", () => {
    for (const value of [null, undefined, "text", 3, [], {}, { fr: "" }, { fr: 5 }]) {
      expect(localize(value, "fr")).toBeNull();
    }
  });

  it("applies French spacing to French text only", () => {
    expect(localize({ fr: "Notre vision : servir", en: "Ready ?" }, "fr")?.text).toBe("Notre vision\u00a0: servir");
    expect(localize({ fr: "Notre vision : servir", en: "Ready ?" }, "en")?.text).toBe("Ready ?");
  });
});

describe("frenchSpacing", () => {
  it("puts a non-breaking space before double punctuation and inside guillemets", () => {
    expect(frenchSpacing("Pourquoi ? Parce que « oui » !")).toBe("Pourquoi\u00a0? Parce que «\u00a0oui\u00a0»\u00a0!");
    expect(frenchSpacing("Matthieu 5 : 16")).toBe("Matthieu 5\u00a0: 16");
  });

  it("leaves links, times and Markdown untouched", () => {
    const text = "Voir https://example.org/a?b=1 à 10:30 — **gras** ; fin";
    expect(frenchSpacing(text)).toBe("Voir https://example.org/a?b=1 à 10:30 — **gras**\u00a0; fin");
  });
});

describe("createLocalizer", () => {
  it("remembers whether any field fell back", () => {
    const full = createLocalizer("en");
    full.text({ fr: "Titre", en: "Title" });
    expect(full.translated).toBe(true);

    const partial = createLocalizer("en");
    partial.text({ fr: "Titre", en: "Title" });
    partial.text({ fr: "Texte" });
    partial.text(null);
    expect(partial.translated).toBe(false);
  });
});

describe("toI18n", () => {
  it("trims, drops empty languages and returns null when nothing is left", () => {
    expect(toI18n(" Titre ", "")).toEqual({ fr: "Titre" });
    expect(toI18n("Titre", "Title")).toEqual({ fr: "Titre", en: "Title" });
    expect(toI18n("  ", undefined)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { splitCitation, splitHeadline } from "./headline";

describe("splitHeadline", () => {
  it("accents the closing word", () => {
    expect(splitHeadline("Un lieu pour rencontrer Dieu")).toEqual({ lead: "Un lieu pour rencontrer", accent: "Dieu" });
    expect(splitHeadline("A place to encounter God")).toEqual({ lead: "A place to encounter", accent: "God" });
  });

  it("keeps French punctuation with its word", () => {
    expect(splitHeadline("Comment devenons-nous sel et lumière\u00a0?")).toEqual({
      lead: "Comment devenons-nous sel et",
      accent: "lumière\u00a0?",
    });
  });

  it("leaves a single word whole", () => {
    expect(splitHeadline("  Bienvenue ")).toEqual({ lead: "Bienvenue", accent: "" });
    expect(splitHeadline("")).toEqual({ lead: "", accent: "" });
  });
});

describe("splitCitation", () => {
  it("separates the reference that closes a verse", () => {
    expect(splitCitation("Que votre lumière luise. Matthieu 5\u00a0: 16")).toEqual({
      quote: "Que votre lumière luise.",
      reference: "Matthieu 5\u00a0: 16",
    });
    expect(splitCitation("Let your light so shine. Matthew 5:16")).toEqual({
      quote: "Let your light so shine.",
      reference: "Matthew 5:16",
    });
  });

  it("returns a text without a numbered reference whole", () => {
    expect(splitCitation("Venez tel que vous êtes.")).toEqual({ quote: "Venez tel que vous êtes.", reference: "" });
    expect(splitCitation("Sel de la terre. Lumière du monde")).toEqual({ quote: "Sel de la terre. Lumière du monde", reference: "" });
  });
});

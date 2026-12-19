import { describe, expect, it } from "vitest";
import { contentExists, contentTarget } from "./content-lookup";

describe("content addressed by a slug", () => {
  it("is recognised on the four content routes only", () => {
    expect(contentTarget("/une-page")).toEqual({ kind: "page", slug: "une-page" });
    expect(contentTarget("/sermons/les-batailles-spirituelles")).toEqual({ kind: "sermon", slug: "les-batailles-spirituelles" });
    expect(contentTarget("/events/marathon-de-priere/")).toEqual({ kind: "event", slug: "marathon-de-priere" });
    expect(contentTarget("/news/une-actualite")).toEqual({ kind: "article", slug: "une-actualite" });
    for (const path of ["/", "/about", "/sermons", "/events", "/news", "/visit", "/sign-in", "/giving", "/privacy", "/terms", "/a/b", "/sermons/a/b", "/about/x"]) {
      expect(contentTarget(path), path).toBeNull();
    }
  });

  // No database is configured in tests: the content file answers.
  it("finds what the pilot church published and nothing else", async () => {
    expect(await contentExists("slm", { kind: "sermon", slug: "les-armes-spirituelles" })).toBe(true);
    expect(await contentExists("slm", { kind: "page", slug: "men-of-impact" })).toBe(true);
    expect(await contentExists("slm", { kind: "event", slug: "marathon-de-priere" })).toBe(true);
    expect(await contentExists("slm", { kind: "event", slug: "les-batailles-spirituelles" })).toBe(false);
    expect(await contentExists("slm", { kind: "page", slug: "page-inconnue" })).toBe(false);
    expect(await contentExists("slm", { kind: "article", slug: "page-inconnue" })).toBe(false);
    expect(await contentExists("unknown-church", { kind: "sermon", slug: "les-batailles-spirituelles" })).toBe(false);
  });

  it("refuses slugs the database could never hold, without looking them up", async () => {
    for (const slug of ["Majuscule", "a b", "a--b", "-a", "é", "x".repeat(121), "a.b"]) {
      expect(await contentExists("slm", { kind: "page", slug }), slug).toBe(false);
    }
  });

  it("tells a page from an article and hides drafts and scheduled pages", async () => {
    expect(await contentExists("demo", { kind: "page", slug: "about" })).toBe(true);
    expect(await contentExists("demo", { kind: "article", slug: "about" })).toBe(false);
    expect(await contentExists("demo", { kind: "article", slug: "actualite-1" })).toBe(true);
    expect(await contentExists("demo", { kind: "page", slug: "terms" })).toBe(false); // draft
    expect(await contentExists("demo", { kind: "page", slug: "page-programmee" }, Date.parse("2026-12-19T10:00:00Z"))).toBe(false);
    expect(await contentExists("demo", { kind: "event", slug: "evenement-brouillon" })).toBe(false);
  });
});

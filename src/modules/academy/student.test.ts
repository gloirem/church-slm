import { describe, expect, it } from "vitest";
import { externalSiteRoute } from "@/lib/tenant/external-site";
import { safeNextPath } from "@/modules/portal/model";
import { nextLesson, parseLesson, percentOf } from "./model";

describe("the text of a lesson", () => {
  it("reads the signs at the start of a line", () => {
    expect(parseLesson("# Titre\n\nUn **mot**.\n> Si un homme… | Jean 3:3\n- un\n- deux\n? Pourquoi ?\n! Retenir")).toEqual([
      { kind: "heading", text: "Titre" },
      { kind: "paragraph", text: "Un **mot**." },
      { kind: "verse", text: "Si un homme…", ref: "Jean 3:3" },
      { kind: "list", items: ["un", "deux"] },
      { kind: "reflect", items: ["Pourquoi ?"] },
      { kind: "remember", items: ["Retenir"] },
    ]);
  });
  it("leaves ordinary text alone", () => {
    expect(parseLesson("#sans espace\n-5 degrés")).toEqual([{ kind: "paragraph", text: "#sans espace" }, { kind: "paragraph", text: "-5 degrés" }]);
    expect(parseLesson("> Verset seul")).toEqual([{ kind: "verse", text: "Verset seul", ref: null }]);
    expect(parseLesson("")).toEqual([]);
  });
});

describe("where a student continues", () => {
  const lessons = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("opens the first lesson not finished", () => {
    expect(nextLesson(lessons, new Set(["a", "c"]))?.id).toBe("b");
    expect(nextLesson(lessons, new Set(["a", "b", "c"]))).toBeNull();
  });
  it("counts without dividing by zero", () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });
  it("comes back to the student space after sign-in, and keeps the certificate check here", () => {
    expect(safeNextPath("/me/academy")).toBe("/me/academy");
    expect(safeNextPath("//ailleurs.example")).toBeNull();
    expect(externalSiteRoute("https://site.example", "/academy/verify/ABC").kind).toBe("stay");
    expect(externalSiteRoute("https://site.example", "/academy").kind).toBe("external");
  });
});

import { describe, expect, it } from "vitest";
import en from "./messages/en.json";
import fr from "./messages/fr.json";

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
}

describe("message files", () => {
  it("define exactly the same keys in French and English", () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });

  it("use a non-breaking space before French double punctuation", () => {
    const offenders = keys(fr).filter((path) => {
      const text = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], fr);
      return typeof text === "string" && /[^\s\u00a0\u202f][:;?!](\s|$)| [:;?!]/.test(text);
    });
    expect(offenders).toEqual([]);
  });
});

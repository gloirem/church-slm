import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Church OS speaks the church's language. Technical words must not reach the
 * people who use it: this test fails when one appears in the wording.
 * Allowed: screens only shown when the app is not connected (previews), the
 * internal design page, the technical e-mail setup, and the Academy's course
 * "modules" (a teaching word).
 */
const WORDS: Record<string, RegExp[]> = {
  fr: [/\bRLS\b/, /\bslug\b/i, /\bCMS\b/, /base de données/i, /rôles? système/i, /\bportée\b/i, /\bworkflow\b/i, /\btenant\b/i, /\bUUID\b/, /\bJSON\b/, /\bSQL\b/, /\bAPI\b/, /\btoken\b/i, /\bbackend\b/i, /\bserveur\b/i, /\bmodules?\b/i],
  en: [/\bRLS\b/, /\bslug\b/i, /\bCMS\b/, /\bdatabase\b/i, /system roles?/i, /\bscope\b/i, /\bworkflow\b/i, /\btenant\b/i, /\bUUID\b/, /\bJSON\b/, /\bSQL\b/, /\bAPI\b/, /\btoken\b/i, /\bbackend\b/i, /\bserver\b/i, /\bmodules?\b/i, /\bmedia id\b/i],
};
const ALLOWED = [/\.preview$/, /^admin\.previewBody$/, /^portal\.preview$/, /^designSystem\./, /^comms\.settings\.step/, /^academy\./, /^help\.pages\.academyCourse\./, /^cms\.errors\.notConnected$/];

function strings(value: unknown, path: string[] = []): [string, string][] {
  if (typeof value === "string") return [[path.join("."), value]];
  if (Array.isArray(value)) return value.flatMap((item, index) => strings(item, [...path, String(index)]));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, item]) => strings(item, [...path, key]));
  return [];
}

describe("plain language", () => {
  for (const locale of ["fr", "en"]) {
    it(`uses no technical words in ${locale}`, () => {
      const messages = JSON.parse(readFileSync(join(process.cwd(), "src/i18n/messages", `${locale}.json`), "utf8"));
      const found = strings(messages)
        .filter(([path]) => !ALLOWED.some((rule) => rule.test(path)))
        .filter(([, text]) => WORDS[locale].some((word) => word.test(text)))
        .map(([path, text]) => `${path}: ${text.slice(0, 80)}`);
      expect(found).toEqual([]);
    });
  }
});

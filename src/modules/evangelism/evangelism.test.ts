import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/messages/fr.json";
import en from "@/i18n/messages/en.json";
import { contactAllowed, MISSING_KEYS, parseQueue, share } from "./model";

describe("evangelism model", () => {
  it("keeps contact details only with consent, and a guardian's for a minor", () => {
    expect(contactAllowed({ consent: false, ageBand: "adult", guardianConsent: false })).toBe(false);
    expect(contactAllowed({ consent: true, ageBand: "adult", guardianConsent: false })).toBe(true);
    expect(contactAllowed({ consent: true, ageBand: "minor", guardianConsent: false })).toBe(false);
    expect(contactAllowed({ consent: true, ageBand: "minor", guardianConsent: true })).toBe(true);
  });
  it("computes shares without dividing by zero", () => {
    expect(share(1, 3)).toBe(33);
    expect(share(0, 0)).toBeNull();
  });
  it("reads the phone's queue safely", () => {
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue("not json")).toEqual([]);
    expect(parseQueue(JSON.stringify([{ kind: "activity", clientRef: "a", campaignId: "c", savedAt: "x", data: {} }, { junk: 1 }]))).toHaveLength(1);
  });
  it("names every safeguard the database can report as missing, in both languages", () => {
    const sql = readFileSync("supabase/migrations/20270102090000_evangelism_extensions.sql", "utf8");
    const block = sql.slice(sql.indexOf("create function app.mission_missing"), sql.indexOf("revoke all on function app.mission_missing"));
    const messages = [...block.matchAll(/then '([^']+)'/g)].map((match) => match[1]);
    expect(messages.sort()).toEqual(Object.keys(MISSING_KEYS).sort());
    for (const key of Object.values(MISSING_KEYS)) {
      expect(fr.evangelism.missions.missing).toHaveProperty(key);
      expect(en.evangelism.missions.missing).toHaveProperty(key);
    }
  });
});

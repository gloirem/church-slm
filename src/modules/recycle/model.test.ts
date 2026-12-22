import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { inWords, RECYCLE_KINDS, TABLE_WORDS } from "./model";

const sql = readFileSync("supabase/migrations/20270126100000_recycle_bin.sql", "utf8");

describe("recycle bin", () => {
  it("knows the same kinds as the database", () => {
    const list = sql.slice(sql.indexOf("create function app.recycle_kinds"), sql.indexOf("-- May the reader delete"));
    expect([...list.matchAll(/^ {4}\('([a-z_]+)'/gm)].map((match) => match[1]).sort()).toEqual([...RECYCLE_KINDS].sort());
  });
  it("names every kind, every word and every refusal in both languages", () => {
    for (const messages of [fr, en]) {
      expect(Object.keys(messages.recycle.kinds).sort()).toEqual([...RECYCLE_KINDS].sort());
      for (const word of [...new Set(Object.values(TABLE_WORDS)), "other"]) expect(messages.recycle.words).toHaveProperty(word);
      for (const match of sql.matchAll(/then '([a-z]+)' end/g)) expect(messages.recycle.refusals).toHaveProperty(match[1]);
    }
  });
  it("adds up what shares a word and leaves the unknown last", () => {
    expect(inWords({ audit_x: 9, followups: 1, followup_contacts: 2, members: 1 })).toEqual([{ word: "followup", count: 3 }, { word: "member", count: 1 }, { word: "other", count: 9 }]);
  });
});

import { describe, expect, it } from "vitest";
import { extractSocialState, headingFor, importPayload, levelOf, needsPastor, socialAbilities, summarizeSocialState } from "./model";

describe("social model", () => {
  it("reads the level from the 27-point grid", () => {
    expect([0, 8, 9, 15, 16, 21, 22, 27].map(levelOf)).toEqual(["low", "low", "moderate", "moderate", "high", "high", "critical", "critical"]);
  });
  it("knows when the senior pastor approves", () => {
    const base = { kind: "cash" as const, currency: "USD" as const, thresholdUsd: 300, thresholdCdf: 690000, teamMember: false };
    expect(needsPastor({ ...base, amount: 300 })).toBe(false);
    expect(needsPastor({ ...base, amount: 301 })).toBe(true);
    expect(needsPastor({ ...base, currency: "CDF", amount: 690001 })).toBe(true);
    expect(needsPastor({ ...base, amount: 10, teamMember: true })).toBe(true);
    expect(needsPastor({ ...base, kind: "in_kind", amount: null })).toBe(false);
  });
  it("suggests a heading from the case type", () => {
    expect(headingFor("orphan")).toBe("schooling");
    expect(headingFor("bereavement")).toBe("bereavement");
    expect(headingFor("prisoner")).toBe("other");
  });
  it("reads the tool's file and keeps only settings, budgets and partners", () => {
    const html = `<html><script data-slm type="application/json" id="slm-embed">${JSON.stringify({ S: { seuils: { USD: [300] }, rep: { deces: 19 }, dossiers: [{ id: 1 }], benef: [{ nom: "x" }], budgets: { "2027": { rec: [{}, {}] } }, users: [{ name: "u" }] } })}</script></html>`;
    const state = extractSocialState(html);
    expect(state).not.toBeNull();
    expect(summarizeSocialState(state!)).toEqual({ years: ["2027"], recurring: 2, partners: 0, people: 1, cases: 1 });
    const payload = importPayload(state!);
    expect(payload.dossiers).toEqual([]);
    expect(payload.benef).toEqual([]);
    expect("users" in payload).toBe(false);
    expect(extractSocialState("<html>nothing</html>")).toBeNull();
  });
  it("gives each role its actions", () => {
    expect(socialAbilities(["treasurer"], false)).toMatchObject({ treasurer: true, intake: false, lead: false, team: true });
    expect(socialAbilities([], true)).toMatchObject({ team: false, approve: true });
  });
});

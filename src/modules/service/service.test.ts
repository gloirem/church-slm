import { describe, expect, it } from "vitest";
import { getChurch } from "@/lib/tenant/churches";
import { isAdminRoute } from "@/modules/admin/sections";
import { attendanceTotal, fieldsFrom, likelyDay, moneyTotals, parseOutbox, weekStart } from "./model";

describe("Mon service", () => {
  it("opens the week and one department's questions, nothing else", () => {
    const church = getChurch("slm")!;
    expect(isAdminRoute(church, "/app/ministries/service")).toBe(true);
    expect(isAdminRoute(church, "/app/ministries/service/00000000-0000-4000-8000-000000000903")).toBe(true);
    expect(isAdminRoute(church, "/app/ministries/service/other")).toBe(false);
  });
  it("starts the week on Monday, a Sunday closing its own week", () => {
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
  });
  it("proposes the last day the church met", () => {
    const services = [{ weekday: 0, label: { fr: "Culte" } }];
    expect(likelyDay("2026-12-27", services)).toBe("2026-12-27");
    expect(likelyDay("2026-12-23", services)).toBe("2026-12-20");
    expect(likelyDay("2026-12-23", [])).toBe("2026-12-23");
  });
  it("adds people and money without counting first visits twice", () => {
    expect(attendanceTotal({ men: 40, women: "65", children: 30, first_time: 4 })).toBe(135);
    expect(moneyTotals([{ category: "Dîme", currency: "USD", amount: "120.50" }, { category: "Offrande", currency: "USD", amount: 10 }])).toEqual({ USD: 130.5, CDF: 0 });
  });
  it("reads the phone's waiting reports safely", () => {
    expect(parseOutbox("nonsense")).toEqual([]);
    expect(parseOutbox('[{"clientRef":"a","ministryId":"b"},{"x":1}]')).toHaveLength(1);
  });
  it("keeps the keys of existing questions and makes new ones", () => {
    const before = [{ k: "present", t: "n" as const, l: { fr: "Présents", en: "Present" }, r: true }];
    expect(fieldsFrom({ label_0: "Présents", key_0: "present", type_0: "n", required_0: "on", label_1: "Étape suivante", type_1: "t", label_2: " " }, before)).toEqual([
      { k: "present", t: "n", l: { fr: "Présents", en: "Present" }, r: true },
      { k: "etape_suivante", t: "t", l: { fr: "Étape suivante", en: "Étape suivante" }, r: false },
    ]);
  });
});

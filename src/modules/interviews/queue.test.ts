import { describe, expect, it } from "vitest";
import { receivingDays, receivingTimes, waited, workLine } from "./queue";

describe("the interview waiting list", () => {
  it("describes someone's work once", () => {
    expect(workLine({ situation_pro: "salarie", profession: "Mécanicien", activite: "Mécanicien" }, { salarie: "Salarié(e) (travaille pour un employeur)" })).toBe("Salarié(e) · Mécanicien");
    expect(workLine(null, {})).toBe("");
  });
  it("says how long someone has waited", () => {
    const now = new Date("2026-12-22T18:00:00Z");
    expect(waited("2026-12-22T17:48:00Z", now)).toBe("12 min");
    expect(waited("2026-12-22T16:55:00Z", now)).toBe("1 h 05");
  });
  it("offers the church's receiving days and times", () => {
    expect(receivingDays("2026-12-22", 2, 2)).toEqual(["2026-12-22", "2026-12-29"]);
    const times = receivingTimes({ from: "17:00", to: "21:00", stepMinutes: 20 });
    expect([times.length, times[0], times.at(-1)]).toEqual([12, "17:00", "20:40"]);
  });
});

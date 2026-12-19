import { describe, expect, it } from "vitest";
import { isModuleEnabled } from "./modules";
import { getChurch } from "./churches";

describe("isModuleEnabled", () => {
  it("follows the package tiers", () => {
    expect(isModuleEnabled({ packageId: "entry" }, "members")).toBe(true);
    expect(isModuleEnabled({ packageId: "entry" }, "website")).toBe(false);
    expect(isModuleEnabled({ packageId: "essential" }, "website")).toBe(true);
    expect(isModuleEnabled({ packageId: "essential" }, "academy")).toBe(false);
    expect(isModuleEnabled({ packageId: "growth" }, "academy")).toBe(true);
    expect(isModuleEnabled({ packageId: "growth" }, "networkDashboard")).toBe(false);
    expect(isModuleEnabled({ packageId: "network" }, "networkDashboard")).toBe(true);
  });

  it("each tier includes everything from the tier below", () => {
    const tiers = ["entry", "essential", "growth", "network"] as const;
    const modules = ["members", "visitors", "attendance", "bibleReading", "website", "finance"] as const;
    for (const key of modules) {
      const states = tiers.map((packageId) => isModuleEnabled({ packageId }, key));
      expect(states).toEqual([...states].sort());
    }
  });
});

describe("pilot church seed", () => {
  it("contains no unverified facts", () => {
    const slm = getChurch("slm");
    expect(slm?.name).toBe("Salt and Light Ministries");
    expect(slm?.content.serviceTimes).toEqual([]);
    expect(slm?.content.pastorWord).toBeNull();
    expect(Object.values(slm?.content.contact ?? {})).toEqual([null, null, null, null]);
  });

  it("hides the demo tenant unless explicitly enabled", () => {
    expect(getChurch("demo")).toBeUndefined();
  });
});

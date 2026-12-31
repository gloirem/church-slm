import { describe, expect, it } from "vitest";
import { joinStreet, splitStreet, streetParts, withStreet } from "./street";

describe("the address in its parts", () => {
  const parts = { avenue: "Kabinda", numero: "904", reference: "derrière le Gouvernorat" };
  const whole = "Kabinda 904, Joli Site, Kolwezi, derrière le Gouvernorat";
  it("writes and reads back the same address", () => {
    expect(joinStreet({ ...parts, quartier: "Joli Site", ville: "Kolwezi" })).toBe(whole);
    expect(splitStreet(whole, "Joli Site", "Kolwezi")).toEqual(parts);
  });
  it("does not take the town alone for an address", () => expect(joinStreet({ ville: "Kolwezi" })).toBe(""));
  it("loses nothing of an address typed in one line", () => {
    expect(splitStreet("Av. du 30 juin, près du marché, Mutoshi", "", "")).toEqual({ avenue: "Av. du 30 juin", numero: "", reference: "près du marché, Mutoshi" });
    expect(splitStreet("Avenue Latin n° 12B")).toEqual({ avenue: "Avenue Latin", numero: "12B", reference: "" });
    expect(splitStreet("14")).toEqual({ avenue: "", numero: "14", reference: "" });
  });
  it("follows an address changed elsewhere", () => {
    const extra = { ...parts, quartier: "Joli Site", ville: "Kolwezi" };
    expect(streetParts(whole, extra)).toEqual(parts);
    expect(streetParts("Mission 7, Joli Site", extra)).toEqual({ avenue: "Mission", numero: "7", reference: "" });
    expect(streetParts(null, {})).toEqual({ avenue: "", numero: "", reference: "" });
  });
  it("leaves alone a form that asks for the whole address", () => {
    expect(withStreet({ address: "X" })).toEqual({ address: "X" });
    expect(withStreet({ cf_avenue: "Mission", cf_numero: "7", cf_ville: "Kolwezi" }).address).toBe("Mission 7, Kolwezi");
  });
});

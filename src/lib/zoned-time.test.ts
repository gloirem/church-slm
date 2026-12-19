import { describe, expect, it } from "vitest";
import { fromZonedInput, toZonedInput } from "./zoned-time";

describe("zoned date-time inputs", () => {
  it("converts a wall-clock time in the church's zone to a UTC instant and back", () => {
    expect(fromZonedInput("2027-01-10T09:00", "Africa/Lubumbashi")).toBe("2027-01-10T07:00:00.000Z");
    expect(toZonedInput("2027-01-10T07:00:00.000Z", "Africa/Lubumbashi")).toBe("2027-01-10T09:00");
    expect(fromZonedInput("2027-01-10T00:30", "Africa/Kinshasa")).toBe("2027-01-09T23:30:00.000Z");
  });

  it("follows daylight saving time where it applies", () => {
    expect(fromZonedInput("2027-07-01T12:00", "Europe/Paris")).toBe("2027-07-01T10:00:00.000Z");
    expect(fromZonedInput("2027-01-01T12:00", "Europe/Paris")).toBe("2027-01-01T11:00:00.000Z");
  });

  it("handles empty and malformed values", () => {
    expect(toZonedInput(null, "UTC")).toBe("");
    expect(fromZonedInput("", "UTC")).toBeNull();
    expect(fromZonedInput("10/01/2027 09:00", "UTC")).toBeNull();
  });
});

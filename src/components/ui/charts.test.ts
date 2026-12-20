import { describe, expect, it } from "vitest";
import { axisTicks } from "./charts";

describe("axisTicks", () => {
  it("starts at zero, covers the maximum, and uses round steps", () => {
    expect(axisTicks(0)).toEqual([0, 1]);
    expect(axisTicks(970)).toEqual([0, 250, 500, 750, 1000]);
    expect(axisTicks(34111)).toEqual([0, 10000, 20000, 30000, 40000]);
    expect(axisTicks(7)).toEqual([0, 2, 4, 6, 8]);
    for (const max of [1, 3, 12, 99, 101, 4567, 123456]) {
      const ticks = axisTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
});

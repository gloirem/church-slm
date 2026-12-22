import { describe, expect, it } from "vitest";
import { splitAmount } from "./charts";

describe("figure tiles", () => {
  it("keeps the currency apart from the amount", () => {
    expect(splitAmount("304\u202f511\u00a0USD")).toEqual({ amount: "304\u202f511", currency: "USD", before: false });
    expect(splitAmount("USD\u00a0304,511")).toEqual({ amount: "304,511", currency: "USD", before: true });
    expect(splitAmount("12")).toEqual({ amount: "12", currency: null, before: false });
    expect(splitAmount("45 %")).toEqual({ amount: "45 %", currency: null, before: false });
  });
});

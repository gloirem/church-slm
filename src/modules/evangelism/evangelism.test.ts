import { describe, expect, it } from "vitest";
import { contactAllowed, parseQueue, share } from "./model";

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
});

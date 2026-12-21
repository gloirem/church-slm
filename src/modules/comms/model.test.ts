import { describe, expect, it } from "vitest";
import { APPROVED_AUDIENCES, isCommsTab, tally } from "./model";

describe("communications model", () => {
  it("knows its tabs", () => {
    expect(isCommsTab("approvals")).toBe(true);
    expect(isCommsTab("inbox")).toBe(false);
  });
  it("asks approval for the whole church, a branch and chosen people only", () => {
    expect(APPROVED_AUDIENCES).toEqual(["church", "branch", "people"]);
  });
  it("tallies deliveries by channel, outcome and reason", () => {
    const rows = [
      { channel: "email", status: "sent", skip_reason: null },
      { channel: "email", status: "skipped", skip_reason: "no_consent" },
      { channel: "email", status: "skipped", skip_reason: "no_consent" },
      { channel: "in_app", status: "sent", skip_reason: null },
    ];
    expect(tally(rows)).toEqual([
      { channel: "email", status: "skipped", reason: "no_consent", count: 2 },
      { channel: "email", status: "sent", reason: null, count: 1 },
      { channel: "in_app", status: "sent", reason: null, count: 1 },
    ]);
  });
});

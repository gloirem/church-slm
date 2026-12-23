import { describe, expect, it } from "vitest";
import { isLessonPath, MEMBER_TABS, memberTabOf } from "./model";

describe("member app tabs", () => {
  it("opens each tab on its own first screen, without a back arrow", () => {
    for (const tab of MEMBER_TABS) expect(memberTabOf(tab.href)).toEqual({ tab: tab.key, root: true });
  });
  it("keeps the right tab lit on inner pages", () => {
    expect(memberTabOf("/me/edit")).toEqual({ tab: "profile", root: false });
    expect(memberTabOf("/me/formation")).toEqual({ tab: "bible", root: false });
    expect(memberTabOf("/me/care")).toEqual({ tab: "home", root: false });
    expect(memberTabOf("/me/academy/abc")).toEqual({ tab: "home", root: false });
  });
  it("steps aside only for a lesson", () => {
    expect(isLessonPath("/me/academy/abc/def")).toBe(true);
    expect(isLessonPath("/me/academy/certificate/def")).toBe(false);
    expect(isLessonPath("/me/academy/abc")).toBe(false);
  });
});

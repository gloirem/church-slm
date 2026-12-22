import { describe, expect, it } from "vitest";
import { isSignInProfile, profileHome, SIGN_IN_PROFILES } from "./profiles";

describe("sign-in profiles", () => {
  it("opens the page of the profile chosen", () => {
    expect(profileHome("finance", 3)).toBe("/app/finance");
    expect(profileHome("department_leader", 2)).toBe("/app/ministries");
    expect(profileHome("member", 5)).toBe("/me");
  });
  it("sends a person without any workspace role to their own space, whatever the tile", () => {
    expect(profileHome("senior_pastor", 0)).toBe("/me");
  });
  it("ignores an unknown or missing choice", () => {
    expect(profileHome("hacker", 3)).toBeNull();
    expect(profileHome(undefined, 3)).toBeNull();
    expect(isSignInProfile("//evil.example")).toBe(false);
  });
  it("only opens pages of the application", () => {
    for (const profile of SIGN_IN_PROFILES) expect(profile.home.startsWith("/app") || profile.home === "/me" || profile.home === "/me/academy").toBe(true);
  });
});

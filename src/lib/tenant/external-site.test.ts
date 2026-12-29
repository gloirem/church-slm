import { describe, expect, it } from "vitest";
import { externalSiteRoute } from "./external-site";

const SITE = "https://saltnlightm.com/";

describe("a church with its own website", () => {
  it("opens the sign-in at the root", () => {
    expect(externalSiteRoute(SITE, "/")).toEqual({ kind: "sign-in" });
    expect(externalSiteRoute(SITE, "")).toEqual({ kind: "sign-in" });
  });
  it("sends the public pages to its website", () => {
    for (const path of ["/about", "/events", "/events/conference-2027", "/sermons", "/visit", "/contact"]) {
      expect(externalSiteRoute(SITE, path)).toEqual({ kind: "external", url: SITE });
    }
  });
  it("keeps sign-in, member space, workspace, tickets and forms here", () => {
    for (const path of ["/adhesion", "/start", "/sign-in", "/forgot-password", "/invitation/abc", "/me", "/me/reading", "/app", "/app/members", "/tickets/AB12", "/unsubscribe/t", "/respond/x"]) {
      expect(externalSiteRoute(SITE, path)).toEqual({ kind: "stay" });
    }
  });
  it("changes nothing for a church without one", () => {
    expect(externalSiteRoute(undefined, "/about")).toEqual({ kind: "stay" });
  });
});

import { describe, expect, it } from "vitest";
import { isAdminPath, localizePath, parseAppPath, splitLocale } from "./routing";

describe("splitLocale", () => {
  it("separates a supported locale prefix", () => {
    expect(splitLocale("/fr")).toEqual({ locale: "fr", rest: "/" });
    expect(splitLocale("/en/app/members")).toEqual({ locale: "en", rest: "/app/members" });
  });

  it("reports no locale for other paths", () => {
    expect(splitLocale("/")).toEqual({ locale: null, rest: "/" });
    expect(splitLocale("/de/about")).toEqual({ locale: null, rest: "/de/about" });
    expect(splitLocale("/french")).toEqual({ locale: null, rest: "/french" });
  });
});

describe("localizePath", () => {
  it("prefixes the locale without a trailing slash", () => {
    expect(localizePath("fr", "/")).toBe("/fr");
    expect(localizePath("en", "/app/members")).toBe("/en/app/members");
  });
});

describe("parseAppPath", () => {
  it("gives the same result for the browser URL and the internal route", () => {
    const expected = { locale: "en", path: "/about" };
    expect(parseAppPath("/en/about", "slm")).toEqual(expected);
    expect(parseAppPath("/slm/en/about", "slm")).toEqual(expected);
  });

  it("handles the homepage and trailing slashes", () => {
    expect(parseAppPath("/slm/fr", "slm")).toEqual({ locale: "fr", path: "/" });
    expect(parseAppPath("/fr/app/", undefined)).toEqual({ locale: "fr", path: "/app" });
  });
});

describe("isAdminPath", () => {
  it("matches /app and its children only", () => {
    expect(isAdminPath("/app")).toBe(true);
    expect(isAdminPath("/app/members")).toBe(true);
    expect(isAdminPath("/apply")).toBe(false);
    expect(isAdminPath("/about")).toBe(false);
  });
});

import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ signedIn: true, fail: false }));
vi.mock("@/services/supabase/config", () => ({ getSupabaseConfig: () => ({ url: "https://x.example", anonKey: "k" }) }));
vi.mock("@/modules/website/content-lookup", () => ({ contentExists: async () => true, contentTarget: () => null }));
vi.mock("@/services/supabase/session", async (original) => ({
  ...(await original<typeof import("@/services/supabase/session")>()),
  refreshSession: async (_r: NextRequest, _c: unknown, build: () => NextResponse) => {
    if (state.fail) throw new Error("network");
    const response = build();
    response.cookies.set("sb-x-auth-token", "renewed", { path: "/", maxAge: 1000 });
    return { response, signedIn: state.signedIn };
  },
}));

const { proxy } = await import("./proxy");
const open = (path: string, cookie = "sb-x-auth-token.0=abc", method = "GET") =>
  proxy(new NextRequest(`https://app.saltnlightm.com${path}`, { method, headers: { host: "app.saltnlightm.com", ...(cookie ? { cookie } : {}) } }));
const target = (response: NextResponse) => response.headers.get("location")?.replace("https://app.saltnlightm.com", "") ?? null;

describe("the sign-in page for somebody still signed in", () => {
  beforeEach(() => Object.assign(state, { signedIn: true, fail: false }));

  it("leads to their own space and keeps the renewed session", async () => {
    const response = await open("/fr/sign-in");
    expect(target(response)).toBe("/fr/start");
    expect(response.cookies.get("sb-x-auth-token")).toMatchObject({ value: "renewed", maxAge: 1000, path: "/" });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("goes to a known page asked for, never elsewhere", async () => {
    expect(target(await open("/fr/sign-in?next=/me/giving"))).toBe("/fr/me/giving");
    expect(target(await open("/fr/sign-in?next=//evil.example"))).toBe("/fr/start");
  });

  it("shows the form to everybody else", async () => {
    expect(target(await open("/fr/sign-in", ""))).toBeNull();
    state.signedIn = false;
    expect(target(await open("/fr/sign-in"))).toBeNull();
    state.fail = true;
    expect(target(await open("/fr/sign-in"))).toBeNull();
  });

  it("never intercepts the form being sent", async () => {
    expect(target(await open("/fr/sign-in", undefined, "POST"))).toBeNull();
  });
});

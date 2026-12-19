import { describe, expect, it } from "vitest";
import { resolveChurchSlug, type TenantEnv } from "./resolve";

const churches = [
  { slug: "slm", domains: ["www.salt-light.example"] },
  { slug: "demo", domains: [] },
];
const env: TenantEnv = { rootDomain: "platform.example", localSlug: "slm" };

describe("resolveChurchSlug", () => {
  it("matches a custom domain with or without www, port or case", () => {
    expect(resolveChurchSlug("salt-light.example", churches, env)).toBe("slm");
    expect(resolveChurchSlug("WWW.Salt-Light.example:443", churches, env)).toBe("slm");
  });

  it("matches a subdomain of the platform domain", () => {
    expect(resolveChurchSlug("demo.platform.example", churches, env)).toBe("demo");
  });

  it("rejects unknown or nested subdomains instead of falling back", () => {
    const withFallback = { ...env, fallbackSlug: "slm" };
    expect(resolveChurchSlug("other.platform.example", churches, withFallback)).toBeNull();
    expect(resolveChurchSlug("a.demo.platform.example", churches, withFallback)).toBeNull();
  });

  it("supports {slug}.localhost and the local fallback in development", () => {
    expect(resolveChurchSlug("demo.localhost:3000", churches, env)).toBe("demo");
    expect(resolveChurchSlug("localhost:3000", churches, env)).toBe("slm");
    expect(resolveChurchSlug("127.0.0.1:3000", churches, env)).toBe("slm");
  });

  it("returns null for an unknown host when no fallback is configured", () => {
    expect(resolveChurchSlug("unknown.example.org", churches, env)).toBeNull();
    expect(resolveChurchSlug(null, churches, env)).toBeNull();
  });

  it("uses the configured fallback for unknown hosts, if that church exists", () => {
    expect(resolveChurchSlug("pilot.netlify.app", churches, { ...env, fallbackSlug: "slm" })).toBe("slm");
    expect(resolveChurchSlug("pilot.netlify.app", churches, { ...env, fallbackSlug: "ghost" })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { AUTH_SCHEMAS, PASSWORD_MIN } from "@/modules/auth/schemas";
import { inviteSchema, myContactSchema } from "@/modules/members/schemas";
import { contentTarget } from "@/modules/website/content-lookup";
import { isInvitationToken, isMemberPath, landingPath, safeNextPath } from "./model";
import { hashInvitationToken, newInvitationToken } from "./tokens";

describe("invitation tokens", () => {
  it("are 43 url-safe characters, different every time", () => {
    const a = newInvitationToken();
    const b = newInvitationToken();
    expect(isInvitationToken(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("are hashed the way the database does: hex SHA-256 of the UTF-8 text", () => {
    // Known vector: SHA-256("abc").
    expect(hashInvitationToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hashInvitationToken(newInvitationToken())).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses anything that is not a token", () => {
    for (const value of ["", "short", "a".repeat(44), `${"a".repeat(42)}/`, `${"a".repeat(42)}=`, null, 12]) {
      expect(isInvitationToken(value)).toBe(false);
    }
  });
});

describe("where a link may continue after sign-in", () => {
  const token = "A".repeat(43);

  it("accepts the member space, the workspace, the new-password page and an invitation", () => {
    for (const path of ["/me", "/me/edit", "/app", "/reset-password", `/invitation/${token}`]) {
      expect(safeNextPath(path)).toBe(path);
    }
  });

  it("ignores other sites and unknown paths", () => {
    for (const value of [
      "https://example.org/me",
      "//example.org/me",
      "/\\example.org",
      "me",
      "/me/../app/members",
      "/app/members",
      "/invitation/short",
      `/invitation/${token}/extra`,
      `/invitation/${token}?x=1`,
      `https://example.org/invitation/${token}`,
      "",
      null,
      undefined,
    ]) {
      expect(safeNextPath(value)).toBeNull();
    }
  });
});

describe("landing after sign-in", () => {
  it("sends staff to the workspace and everybody else to their own space", () => {
    expect(landingPath(3)).toBe("/app");
    expect(landingPath(0)).toBe("/me");
  });

  it("knows the member space and nothing around it", () => {
    expect(isMemberPath("/me")).toBe(true);
    expect(isMemberPath("/me/edit")).toBe(true);
    expect(isMemberPath("/meeting")).toBe(false);
    expect(isMemberPath("/app")).toBe(false);
  });

  it("keeps the new addresses out of the website's page lookup", () => {
    for (const path of ["/me", "/forgot-password", "/reset-password", "/invitation", "/auth"]) {
      expect(contentTarget(path)).toBeNull();
    }
  });
});

describe("password forms", () => {
  const good = "a".repeat(PASSWORD_MIN);

  it("asks for an e-mail address to send the link to", () => {
    expect(AUTH_SCHEMAS.forgot.safeParse({ email: " a@example.test " }).success).toBe(true);
    expect(AUTH_SCHEMAS.forgot.safeParse({ email: "" }).error?.issues[0].message).toBe("emailRequired");
    expect(AUTH_SCHEMAS.forgot.safeParse({ email: "nope" }).error?.issues[0].message).toBe("emailInvalid");
  });

  it("wants a long enough password, typed twice the same", () => {
    expect(AUTH_SCHEMAS.reset.safeParse({ password: good, confirm: good }).success).toBe(true);
    expect(AUTH_SCHEMAS.reset.safeParse({ password: "short", confirm: "short" }).error?.issues[0].message).toBe("passwordShort");
    expect(AUTH_SCHEMAS.reset.safeParse({ password: "a".repeat(73), confirm: "a".repeat(73) }).error?.issues[0].message).toBe("passwordLong");
    const mismatch = AUTH_SCHEMAS.reset.safeParse({ password: good, confirm: `${good}x` });
    expect(mismatch.error?.issues[0].message).toBe("passwordMismatch");
    expect(mismatch.error?.issues[0].path).toEqual(["confirm"]);
  });

  it("checks the same things when an invited person creates their account", () => {
    expect(AUTH_SCHEMAS.signUp.safeParse({ email: "a@example.test", password: good, confirm: good }).success).toBe(true);
    expect(AUTH_SCHEMAS.signUp.safeParse({ email: "a@example.test", password: good, confirm: "other" }).success).toBe(false);
  });
});

describe("what a person may change on their own record", () => {
  it("keeps phone, e-mail, address and language, and drops everything else", () => {
    const parsed = myContactSchema.parse({
      phone: "+243 900 000 000",
      email: "me@example.test",
      address: " 1 Test street ",
      preferred_locale: "en",
      first_name: "Other",
      date_of_birth: "1990-01-01",
      household_id: "x",
    });
    expect(parsed).toEqual({
      phone: "+243 900 000 000",
      email: "me@example.test",
      address: "1 Test street",
      preferred_locale: "en",
    });
  });

  it("turns empty fields into no value and refuses a bad phone", () => {
    expect(myContactSchema.parse({})).toEqual({ phone: null, email: null, address: null, preferred_locale: null });
    expect(myContactSchema.safeParse({ phone: "abc" }).success).toBe(false);
  });
});

describe("invitation address", () => {
  it("is stored in lower case, as the database requires", () => {
    expect(inviteSchema.parse({ email: "  Jean.Kabila@Example.TEST " })).toEqual({ email: "jean.kabila@example.test" });
  });

  it("is required and must be an address", () => {
    expect(inviteSchema.safeParse({ email: "" }).success).toBe(false);
    expect(inviteSchema.safeParse({ email: "jean" }).success).toBe(false);
  });
});

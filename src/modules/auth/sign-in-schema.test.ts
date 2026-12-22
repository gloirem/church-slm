import { describe, expect, it } from "vitest";
import { signInSchema } from "./sign-in-schema";

const firstError = (input: unknown) => {
  const result = signInSchema.safeParse(input);
  return result.success ? null : result.error.issues[0].message;
};

describe("signInSchema", () => {
  it("accepts a valid email and password, trimming the email", () => {
    const result = signInSchema.parse({ login: "  marie@example.org ", password: "secret" });
    expect(result.login).toBe("marie@example.org");
  });

  it("returns translation keys as error messages", () => {
    expect(firstError({ login: "", password: "x" })).toBe("loginRequired");
    expect(firstError({ login: "marie@", password: "x" })).toBe("loginInvalid");
    expect(firstError({ login: "marie@example.org", password: "" })).toBe("passwordRequired");
  });
});

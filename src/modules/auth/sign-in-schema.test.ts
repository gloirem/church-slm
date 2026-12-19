import { describe, expect, it } from "vitest";
import { signInSchema } from "./sign-in-schema";

const firstError = (input: unknown) => {
  const result = signInSchema.safeParse(input);
  return result.success ? null : result.error.issues[0].message;
};

describe("signInSchema", () => {
  it("accepts a valid email and password, trimming the email", () => {
    const result = signInSchema.parse({ email: "  marie@example.org ", password: "secret" });
    expect(result.email).toBe("marie@example.org");
  });

  it("returns translation keys as error messages", () => {
    expect(firstError({ email: "", password: "x" })).toBe("emailRequired");
    expect(firstError({ email: "marie@", password: "x" })).toBe("emailInvalid");
    expect(firstError({ email: "marie@example.org", password: "" })).toBe("passwordRequired");
  });
});

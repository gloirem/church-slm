import { describe, expect, it } from "vitest";
import { accountSchema } from "./account-schema";

describe("account request", () => {
  const person = { first_name: " Ruth ", last_name: "Mwamba", phone: "0977 000 000" };
  it("accepts a Congolese or a foreign number", () => {
    expect(accountSchema.safeParse(person).success).toBe(true);
    expect(accountSchema.safeParse({ ...person, phone: "+260 97 123 4567" }).success).toBe(true);
  });
  it("refuses a missing name, a tag and a short number", () => {
    for (const wrong of [{ first_name: " " }, { last_name: "<b>" }, { phone: "097" }]) expect(accountSchema.safeParse({ ...person, ...wrong }).success).toBe(false);
  });
});

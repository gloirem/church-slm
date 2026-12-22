import { describe, expect, it } from "vitest";
import { isInternalEmail, isPhoneEntry, loginPhone, showPhone, whatsappLink } from "./phone";

describe("telephone sign-in", () => {
  it("reads one number however it is written", () => {
    for (const value of ["+243 817 169 618", "0817169618", "817169618", "00243817169618", "243 0817169618"]) expect(loginPhone(value)).toBe("243817169618");
    expect(loginPhone("+32 470 12 34 56")).toBe("32470123456");
  });
  it("refuses what is not a number", () => {
    for (const value of ["", "12", "marie", null]) expect(loginPhone(value)).toBeNull();
    expect(isPhoneEntry("marie@example.test")).toBe(false);
    expect(isPhoneEntry("0817169618@x.test")).toBe(false);
  });
  it("shows a number the way people write it", () => {
    expect(showPhone("243817169618")).toBe("+243 817 169 618");
    expect(showPhone("32470123456")).toBe("+32470123456");
  });
  it("recognises internal addresses and prepares a message", () => {
    expect(isInternalEmail("p1@tel.church-platform-slm.netlify.app")).toBe(true);
    expect(isInternalEmail("a@b.test")).toBe(false);
    expect(whatsappLink("243817169618", "Bonjour & merci")).toBe("https://wa.me/243817169618?text=Bonjour%20%26%20merci");
  });
});

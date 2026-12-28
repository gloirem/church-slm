import { describe, expect, it } from "vitest";
import { celebrationKind, celebrationPeriod, daysUntil, messageKey, todayIn, whatsappLink, whatsappNumber, wishContacts } from "./celebrations";

describe("whatsappNumber", () => {
  it("adds the DRC code to a local number", () => {
    expect(whatsappNumber("0812 345 678")).toBe("243812345678");
    expect(whatsappNumber("812345678")).toBe("243812345678");
  });
  it("keeps an international number", () => {
    expect(whatsappNumber("+243 81 234 5678")).toBe("243812345678");
    expect(whatsappNumber("00243812345678")).toBe("243812345678");
    expect(whatsappNumber("+27 82 123 4567")).toBe("27821234567");
  });
  it("refuses what cannot be a number", () => {
    expect(whatsappNumber(null)).toBeNull();
    expect(whatsappNumber("")).toBeNull();
    expect(whatsappNumber("000")).toBeNull();
  });
});

describe("whatsappLink", () => {
  it("prepares the message without sending it", () => {
    expect(whatsappLink("0812345678", "Joyeux anniversaire !")).toBe("https://wa.me/243812345678?text=Joyeux%20anniversaire%20!");
    expect(whatsappLink(null, "x")).toBeNull();
  });
});

describe("periods, kinds and dates", () => {
  it("reads the period and the kind from the address", () => {
    expect(celebrationPeriod("7")).toBe(7);
    expect(celebrationPeriod("0")).toBe(0);
    expect(celebrationPeriod("365")).toBe(365);
    expect(celebrationPeriod("")).toBe(30);
    expect(celebrationPeriod("12")).toBe(30);
    expect(celebrationPeriod(undefined)).toBe(30);
    expect(celebrationKind("wedding")).toBe("wedding");
    expect(celebrationKind("other")).toBeNull();
  });
  it("counts days across a year end", () => {
    expect(daysUntil("2027-01-02", "2026-12-30")).toBe(3);
    expect(daysUntil("2026-12-30", "2026-12-30")).toBe(0);
  });
  it("gives today in the church's time zone", () => {
    expect(todayIn("Africa/Lubumbashi", new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(todayIn("UTC", new Date("2026-12-31T23:30:00Z"))).toBe("2026-12-31");
  });
  it("uses the children's wording under 13", () => {
    expect(messageKey({ kind: "birthday", years: 8 })).toBe("child");
    expect(messageKey({ kind: "birthday", years: 30 })).toBe("birthday");
    expect(messageKey({ kind: "wedding", years: 2 })).toBe("wedding");
  });
});

describe("wishContacts", () => {
  const couple = { kind: "wedding" as const, first_name: "Paul", last_name: "KALALA", phone: "0970000001", partner_name: "Anne NGOY", partner_phone: "+243970000002" };
  it("offers husband and wife for a wedding, once when they share a number", () => {
    expect(wishContacts(couple).map((row) => row.phone)).toEqual(["0970000001", "+243970000002"]);
    expect(wishContacts({ ...couple, partner_phone: "+243970000001" })).toHaveLength(1);
    expect(wishContacts({ ...couple, kind: "birthday" })).toHaveLength(1);
    expect(wishContacts({ ...couple, phone: null, partner_phone: null })).toEqual([]);
  });
});

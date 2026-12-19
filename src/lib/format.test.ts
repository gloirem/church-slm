import { describe, expect, it } from "vitest";
import {
  formatClockTime,
  formatLongDate,
  formatMoney,
  formatNumber,
  formatShortDate,
  formatTime,
  formatWeekday,
} from "./format";

/** Intl uses narrow no-break spaces for French grouping; compare with plain spaces. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

const INSTANT = "2026-12-19T12:30:00Z";
const KOLWEZI = "Africa/Lubumbashi";

describe("money (doc 03, section 7)", () => {
  it("formats USD with two decimals and the ISO code", () => {
    expect(plain(formatMoney(1250, "USD", "fr"))).toBe("1 250,00 USD");
    expect(plain(formatMoney(1250, "USD", "en"))).toBe("USD 1,250.00");
  });

  it("formats CDF without decimals", () => {
    expect(plain(formatMoney(2500000, "CDF", "fr"))).toBe("2 500 000 CDF");
    expect(plain(formatMoney(2500000, "CDF", "en"))).toBe("CDF 2,500,000");
  });

  it("never breaks between the amount and the code", () => {
    expect(formatMoney(1250, "USD", "fr")).not.toContain(" ");
    expect(formatMoney(1250, "USD", "en")).not.toContain(" ");
  });
});

describe("numbers", () => {
  it("uses space and comma in French, comma and point in English", () => {
    expect(plain(formatNumber(12345.6, "fr"))).toBe("12 345,6");
    expect(formatNumber(12345.6, "en")).toBe("12,345.6");
  });
});

describe("dates and times", () => {
  it("formats long dates", () => {
    expect(formatLongDate(INSTANT, "fr", KOLWEZI)).toBe("samedi 19 décembre 2026");
    expect(formatLongDate(INSTANT, "en", KOLWEZI)).toBe("Saturday 19 December 2026");
  });

  it("formats short dates day first in both languages", () => {
    expect(formatShortDate(INSTANT, "fr", KOLWEZI)).toBe("19/12/2026");
    expect(formatShortDate(INSTANT, "en", KOLWEZI)).toBe("19/12/2026");
  });

  it("formats 24-hour times in the church's time zone", () => {
    expect(plain(formatTime(INSTANT, "fr", KOLWEZI))).toBe("14 h 30");
    expect(formatTime(INSTANT, "en", KOLWEZI)).toBe("14:30");
    expect(plain(formatClockTime("9:05", "fr"))).toBe("09 h 05");
  });

  it("uses the church's time zone for the calendar day", () => {
    expect(formatShortDate("2026-12-19T23:30:00Z", "fr", KOLWEZI)).toBe("20/12/2026");
  });

  it("names weekdays from 0 = Sunday", () => {
    expect(formatWeekday(0, "fr")).toBe("dimanche");
    expect(formatWeekday(3, "en")).toBe("Wednesday");
  });
});

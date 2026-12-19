import { describe, expect, it } from "vitest";
import {
  formatClockTime,
  formatDateRange,
  formatDayAndMonth,
  formatEventWhen,
  formatLongDate,
  formatMoney,
  formatMonthYear,
  formatNumber,
  formatShortDate,
  formatTime,
  formatWeekday,
  formatDateBlock,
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

describe("public site dates", () => {
  const zone = "Africa/Lubumbashi";

  it("writes the day of a service and the month of a magazine issue", () => {
    expect(formatDayAndMonth("2026-12-20", "fr")).toBe("dimanche 20 décembre");
    expect(formatDayAndMonth("2026-12-20", "en")).toBe("Sunday 20 December");
    expect(formatMonthYear("2026-11", "fr")).toBe("novembre 2026");
    expect(formatMonthYear("2026-11", "en")).toBe("November 2026");
  });

  it("writes a date range", () => {
    expect(plain(formatDateRange("2026-12-02T00:00:00+02:00", "2026-12-20T23:59:00+02:00", "fr", zone))).toBe("2–20 décembre 2026");
    expect(plain(formatDateRange("2026-12-02T00:00:00+02:00", "2026-12-20T23:59:00+02:00", "en", zone))).toBe("2–20 December 2026");
  });

  it("shows an all-day event as dates only", () => {
    const marathon = { startsAt: "2026-12-02T00:00:00+02:00", endsAt: "2026-12-20T23:59:00+02:00", allDay: true };
    expect(formatEventWhen(marathon, "fr", zone)).toMatchObject({ time: null });
    expect(plain(formatEventWhen(marathon, "en", zone).date)).toBe("2–20 December 2026");
    expect(formatEventWhen({ startsAt: "2026-12-02T00:00:00+02:00", endsAt: null, allDay: true }, "en", zone)).toEqual({
      date: "Wednesday 2 December 2026",
      time: null,
    });
  });

  it("no longer guesses: an event at midnight without the all-day flag keeps its time", () => {
    const when = formatEventWhen({ startsAt: "2026-12-02T00:00:00+02:00", endsAt: null, allDay: false }, "en", zone);
    expect(when.time).toBe("00:00");
  });

  it("gives start and end times for an event within one day", () => {
    const when = formatEventWhen(
      { startsAt: "2027-01-10T09:00:00+02:00", endsAt: "2027-01-10T12:30:00+02:00", allDay: false },
      "fr",
      zone,
    );
    expect(when.date).toBe("dimanche 10 janvier 2027");
    expect(plain(when.time!)).toBe("09 h 00 – 12 h 30");
    expect(formatEventWhen({ startsAt: "2027-01-10T09:00:00+02:00", endsAt: null, allDay: false }, "en", zone).time).toBe("09:00");
  });
});

describe("formatDateBlock", () => {
  it("gives the day and the short month in the church's time zone", () => {
    expect(formatDateBlock("2026-11-17T18:00:00+02:00", "fr", "Africa/Lubumbashi")).toEqual({ day: "17", month: "nov." });
    expect(formatDateBlock("2026-11-17T18:00:00+02:00", "en", "Africa/Lubumbashi")).toEqual({ day: "17", month: "Nov" });
    // 23:30 UTC is already the next day in Lubumbashi.
    expect(formatDateBlock("2026-10-31T23:30:00Z", "fr", "Africa/Lubumbashi")).toEqual({ day: "1", month: "nov." });
  });
});

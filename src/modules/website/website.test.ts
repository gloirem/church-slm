import { describe, expect, it } from "vitest";
import { inquiryErrorFrom, inquirySchema } from "./contact-schema";
import { addDays, localNow, nextService } from "./schedule";
import { hasSermonFilters, parseSermonQuery, sermonQueryString } from "./sermon-query";
import { sitemapPages } from "./site-files";
import type { ServiceSlot } from "./types";
import { videoSource, youtubeId } from "./video";

const ZONE = "Africa/Lubumbashi";
const slot = (id: string, weekday: number, time: string, endTime: string | null = null): ServiceSlot => ({ id, weekday, time, endTime, label: null, isMain: true });
const SUNDAY = [slot("a", 0, "07:30", "09:45"), slot("b", 0, "10:00", "12:30")];

describe("next service", () => {
  it("reads the local date in the church's time zone", () => {
    expect(localNow(new Date("2026-12-19T22:30:00Z"), ZONE)).toEqual({ date: "2026-12-20", weekday: 0, time: "00:30" });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("finds the coming Sunday from a Saturday", () => {
    expect(nextService(SUNDAY, new Date("2026-12-19T10:00:00Z"), ZONE)).toEqual({ date: "2026-12-20", isToday: false, slots: SUNDAY });
  });

  it("keeps a service that is in progress and drops one that is over", () => {
    const during = nextService(SUNDAY, new Date("2026-12-20T07:00:00Z"), ZONE)!; // 09:00 local
    expect(during).toMatchObject({ date: "2026-12-20", isToday: true });
    expect(during.slots.map((item) => item.id)).toEqual(["a", "b"]);
    const between = nextService(SUNDAY, new Date("2026-12-20T07:50:00Z"), ZONE)!; // 09:50 local
    expect(between.slots.map((item) => item.id)).toEqual(["b"]);
  });

  it("moves to next week once the day's services are over", () => {
    expect(nextService(SUNDAY, new Date("2026-12-20T11:00:00Z"), ZONE)).toMatchObject({ date: "2026-12-27", isToday: false });
  });

  it("uses the start time when no end is known, and returns null without services", () => {
    const midweek = [slot("w", 3, "17:30")];
    expect(nextService(midweek, new Date("2026-12-23T15:00:00Z"), ZONE)?.isToday).toBe(true); // 17:00 local
    expect(nextService(midweek, new Date("2026-12-23T16:00:00Z"), ZONE)?.date).toBe("2026-12-30"); // 18:00 local
    expect(nextService([], new Date(), ZONE)).toBeNull();
  });
});

describe("sermon library URL", () => {
  it("reads filters and ignores anything unexpected", () => {
    expect(parseSermonQuery({ q: "  foi ", series: "serie-1", speaker: "Pasteur A", language: "en", page: "3" })).toEqual({
      q: "foi",
      series: "serie-1",
      speaker: "Pasteur A",
      language: "en",
      page: 3,
    });
    expect(parseSermonQuery({ series: "Bad Slug!", language: "de", page: "-2", q: ["a", "b"] })).toEqual({
      q: "a",
      series: "",
      speaker: "",
      language: "",
      page: 1,
    });
    expect(parseSermonQuery({ page: "abc" }).page).toBe(1);
  });

  it("writes short URLs and round-trips", () => {
    const query = parseSermonQuery({ q: "foi et espérance", language: "fr", page: "2" });
    expect(sermonQueryString(query)).toBe("?q=foi+et+esp%C3%A9rance&language=fr&page=2");
    expect(sermonQueryString(parseSermonQuery({}))).toBe("");
    expect(hasSermonFilters(parseSermonQuery({ page: "4" }))).toBe(false);
    expect(hasSermonFilters(query)).toBe(true);
  });
});

describe("video sources", () => {
  it("recognises YouTube links and uses the privacy-friendly embed", () => {
    for (const url of ["https://www.youtube.com/watch?v=abcdefghijk", "https://youtu.be/abcdefghijk?t=3", "https://www.youtube.com/live/abcdefghijk", "https://m.youtube.com/watch?list=x&v=abcdefghijk"]) {
      expect(youtubeId(url)).toBe("abcdefghijk");
    }
    expect(videoSource("https://youtu.be/abcdefghijk")).toEqual({
      kind: "youtube",
      embedUrl: "https://www.youtube-nocookie.com/embed/abcdefghijk",
      posterUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
    });
  });

  it("plays media files and links out for everything else", () => {
    expect(videoSource("https://example.org/a.mp4?x=1").kind).toBe("file");
    expect(videoSource("https://www.facebook.com/watch/?v=1").kind).toBe("link");
    expect(youtubeId("https://evil.example/youtube.com/watch?v=abcdefghijk")).toBeNull();
  });
});

describe("contact and visit form", () => {
  const valid = { kind: "contact" as const, name: " Marie K. ", email: "", phone: "+243 900 000 000", message: "Bonjour", consent: true };
  const errors = (input: unknown) => {
    const result = inquirySchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}:${issue.message}`);
  };

  it("accepts a phone or an e-mail and trims the name", () => {
    const parsed = inquirySchema.parse(valid);
    expect(parsed.name).toBe("Marie K.");
    expect(errors({ ...valid, phone: "", email: "marie@example.org" })).toEqual([]);
  });

  it("requires consent", () => {
    expect(errors({ ...valid, consent: false })).toEqual(["consent:consentRequired"]);
  });

  it("requires a name and one way to reply", () => {
    expect(errors({ ...valid, name: "  " })).toEqual(["name:nameRequired"]);
    expect(errors({ ...valid, phone: "" })).toEqual(["phone:contactRequired"]);
  });

  it("rejects malformed e-mail addresses and phone numbers", () => {
    expect(errors({ ...valid, email: "marie@" })).toEqual(["email:emailInvalid"]);
    expect(errors({ ...valid, phone: "abc" })).toEqual(["phone:phoneInvalid"]);
  });

  it("requires a message for contact but not for a visit", () => {
    expect(errors({ ...valid, message: " " })).toEqual(["message:messageRequired"]);
    expect(errors({ ...valid, kind: "visit", message: "" })).toEqual([]);
    expect(errors({ ...valid, message: "x".repeat(4001) })).toEqual(["message:messageTooLong"]);
    expect(errors({ ...valid, kind: "prayer" })).toHaveLength(1);
  });

  it("maps database errors to what the visitor is told", () => {
    expect(inquiryErrorFrom({ code: "PT429", message: "too_many_requests" })).toBe("rateLimited");
    expect(inquiryErrorFrom({ code: "22023", message: "invalid_phone" })).toBe("invalid");
    expect(inquiryErrorFrom({ message: "fetch failed" })).toBe("network");
  });
});

describe("sitemap pages", () => {
  const index = {
    sermons: [{ slug: "espoir", updatedAt: "2026-12-01T00:00:00Z" }],
    events: [{ slug: "fete", updatedAt: "2026-12-02T00:00:00Z" }],
    pages: [
      { slug: "notre-histoire", type: "page" as const, updatedAt: "2026-12-03T00:00:00Z", noindex: false },
      { slug: "brouillon-public", type: "page" as const, updatedAt: "2026-12-03T00:00:00Z", noindex: true },
      { slug: "about", type: "page" as const, updatedAt: "2026-12-04T00:00:00Z", noindex: false },
      { slug: "visit", type: "page" as const, updatedAt: "2026-12-04T00:00:00Z", noindex: true },
      { slug: "nouvelle", type: "article" as const, updatedAt: "2026-12-05T00:00:00Z", noindex: false },
    ],
  };

  it("lists built-in routes and published content, and respects noindex", () => {
    const paths = sitemapPages({ packageId: "growth" }, index).map((page) => page.path);
    expect(paths).toEqual(expect.arrayContaining(["/", "/about", "/sermons", "/notre-histoire", "/news/nouvelle", "/sermons/espoir", "/events/fete"]));
    expect(paths).not.toContain("/brouillon-public");
    expect(paths).not.toContain("/visit");
    expect(paths.filter((path) => path === "/about")).toHaveLength(1);
    expect(paths).not.toContain("/giving");
  });

  it("is empty for a church without the website module", () => {
    expect(sitemapPages({ packageId: "entry" }, index)).toEqual([]);
  });
});

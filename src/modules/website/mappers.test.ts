import { describe, expect, it } from "vitest";
import { mapAnnouncement, mapBranch, mapEvent, mapMedia, mapNavItem, mapPage, mapProfile, mapSermon, mapServiceSlot, mediaUrl, whatsappLink } from "./mappers";
import { fileId, rowBuilder } from "./sources/build";

const build = rowBuilder("org-1", "2026-12-19T08:00:00Z");
const noMedia = () => null;

describe("mapProfile", () => {
  const row = build.profile({
    welcome_headline: { fr: "Bienvenue", en: "Welcome" },
    welcome_message: { fr: "Un message" },
    pastor_name: "  ",
    phone: "+243 974 280 960",
    whatsapp: "+243 974 280 960",
    social: { facebook: "https://facebook.com/x", youtube: "http://insecure", whatsapp_channel: "https://whatsapp.com/channel/1", other: "https://x" },
    brand_primary: "#1F6F5C",
    logo_media_id: "m1",
  });

  it("localises texts, cleans blanks and builds links", () => {
    const profile = mapProfile(row, "en", (id) => (id === "m1" ? { src: "s", alt: "", width: 1, height: 1 } : null));
    expect(profile.welcomeHeadline).toBe("Welcome");
    expect(profile.welcomeMessage).toBe("Un message");
    expect(profile.pastorName).toBeNull();
    expect(profile.whatsappUrl).toBe("https://wa.me/243974280960");
    expect(profile.social).toEqual({ facebook: "https://facebook.com/x", whatsappChannel: "https://whatsapp.com/channel/1" });
    expect(profile.brand).toEqual({ primary: "#1F6F5C" });
    expect(profile.logo?.src).toBe("s");
    expect(profile.hero).toBeNull();
  });

  it("leaves an unpublished profile empty rather than inventing values", () => {
    const empty = mapProfile(build.profile({}), "fr", noMedia);
    expect(Object.values(empty).filter((value) => value !== null)).toEqual([{}, {}]);
  });
});

describe("whatsappLink", () => {
  it("accepts a wa.me link or a number, and nothing else", () => {
    expect(whatsappLink("https://wa.me/243974280960")).toBe("https://wa.me/243974280960");
    expect(whatsappLink("+243 (974) 280-960")).toBe("https://wa.me/243974280960");
    expect(whatsappLink("https://evil.example/wa.me/1")).toBeNull();
    expect(whatsappLink("[WhatsApp]")).toBeNull();
    expect(whatsappLink(null)).toBeNull();
  });
});

describe("content mappers", () => {
  it("maps a sermon with its series and marks missing translations", () => {
    const series = build.series("s1", "foi", { fr: "La foi", en: "Faith" });
    const row = build.sermon({ id: "1", slug: "espoir", title: { fr: "Espoir" }, series_id: "s1", speaker_name: "Pasteur A", language: "fr" });
    const french = mapSermon(row, "fr", series, noMedia);
    expect(french).toMatchObject({ title: "Espoir", translated: true, series: { slug: "foi", title: "La foi" }, speaker: "Pasteur A" });
    const english = mapSermon(row, "en", series, noMedia);
    expect(english).toMatchObject({ title: "Espoir", translated: false, series: { slug: "foi", title: "Faith" } });
  });

  it("maps events, pages, navigation and announcements", () => {
    const event = mapEvent(build.event({ id: "e", slug: "fete", title: { fr: "Fête", en: "Feast" }, starts_at: "2027-01-10T07:00:00Z", venue: " " }), "en");
    expect(event).toMatchObject({ title: "Feast", venue: null, endsAt: null, translated: true });

    const page = mapPage(build.page({ id: "p", slug: "a-propos", title: { fr: "À propos" }, page_type: "article", noindex: true }), "en");
    expect(page).toMatchObject({ type: "article", title: "À propos", noindex: true, translated: false, body: null });

    expect(mapNavItem(build.nav("n", "header", { fr: "Contact" }, "/contact", 0), "en")).toEqual({ id: "n", href: "/contact", label: "Contact" });
    expect(mapNavItem(build.nav("n", "header", {}, "/contact", 0), "fr")).toBeNull();
    expect(mapAnnouncement(build.announcement({ id: "a", title: { fr: "Annonce" }, body: { fr: "Texte" } }), "fr")).toEqual({ id: "a", title: "Annonce", body: "Texte" });
  });

  it("maps service times to HH:MM with an optional end", () => {
    const row = build.schedule(fileId(1, 1), 0, "07:30", { fr: "Premier culte", en: "First service" }, 0, "09:45");
    expect(mapServiceSlot(row, "fr")).toEqual({ id: row.id, weekday: 0, time: "07:30", endTime: "09:45", label: "Premier culte", isMain: true });
    expect(mapServiceSlot({ ...row, end_time: null }, "en").endTime).toBeNull();
  });

  it("prefers the bilingual address and pastor name, and falls back to the plain ones", () => {
    const row = build.profile({
      pastor_name: "Pasteurs A et B",
      pastor_name_i18n: { fr: "Pasteurs A et B", en: "Pastors A and B" },
      address: "1, rue Test",
      address_i18n: { fr: "1, rue Test", en: "1 Test Street" },
      landmark: { fr: "Derrière la mairie" },
    });
    expect(mapProfile(row, "en", noMedia)).toMatchObject({ pastorName: "Pastors A and B", address: "1 Test Street", landmark: "Derrière la mairie" });
    expect(mapProfile(row, "fr", noMedia)).toMatchObject({ pastorName: "Pasteurs A et B", address: "1, rue Test" });
    const plain = build.profile({ pastor_name: "Pasteur C", address: "2, rue Test" });
    expect(mapProfile(plain, "en", noMedia)).toMatchObject({ pastorName: "Pasteur C", address: "2, rue Test", landmark: null });
  });

  it("carries the all-day flag and maps public branches", () => {
    const event = build.event({ id: "e", slug: "e", title: { fr: "Journée" }, starts_at: "2026-12-02T00:00:00+02:00", is_all_day: true });
    expect(mapEvent(event, "fr").allDay).toBe(true);
    expect(mapBranch({ id: "b", name: "Annexe", is_headquarters: false, address: "  ", service_times: null })).toEqual({
      id: "b",
      name: "Annexe",
      isHeadquarters: false,
      address: null,
    });
  });
});

describe("media", () => {
  it("builds public URLs only when storage is configured", () => {
    expect(mediaUrl("org/hq/a b.jpg", "https://x.supabase.co/")).toBe("https://x.supabase.co/storage/v1/object/public/public-media/org/hq/a%20b.jpg");
    expect(mediaUrl("org/hq/a.jpg", null)).toBeNull();
  });

  it("exposes images only", () => {
    expect(mapMedia(build.media("m", "a.jpg", "image/jpeg", 10, { fr: "Photo" }), "en", "https://x.supabase.co")).toMatchObject({ alt: "Photo" });
    expect(mapMedia(build.media("m", "a.pdf", "application/pdf", 10, null), "fr", "https://x.supabase.co")).toBeNull();
  });
});

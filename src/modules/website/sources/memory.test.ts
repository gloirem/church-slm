import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import archive from "../../../../content/slm/archive-content.json";
import media from "../../../../content/slm/media.json";
import content from "../../../../content/slm/site-content.json";
import { buildImportSql, OUTPUT_FILE } from "../../../../scripts/build-slm-import.mjs";
import { buildImportData } from "../../../../scripts/slm-rows.mjs";
import { mapMedia } from "../mappers";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { isSectionCode, mapSections, PAGE_SECTION_SCHEMAS, parseSection, type PageSectionCode } from "../sections";
import type { SermonQuery } from "../types";
import { EMPTY_DATASET, rowBuilder, slugify } from "./build";
import { DEMO_DATASET } from "./demo";
import { createMemorySource } from "./memory";
import { SLM_DATASET } from "./slm";
import { searchTerm } from "./supabase";

const NOW = new Date("2026-12-19T10:00:00Z");
const all: SermonQuery = { q: "", series: "", speaker: "", language: "", page: 1 };
const visitor = (data = DEMO_DATASET) => createMemorySource(data, "public", () => NOW);
const staff = createMemorySource(DEMO_DATASET, "staff", () => NOW);

describe("visitor view", () => {
  it("shows published sermons only, newest first, twenty per page", async () => {
    const first = await visitor().sermons(all, 20);
    expect(first.total).toBe(24);
    expect(first.rows).toHaveLength(20);
    expect(first.rows.every((row) => row.status === "published")).toBe(true);
    expect(first.rows[0].preached_on! > first.rows[19].preached_on!).toBe(true);
    expect((await visitor().sermons({ ...all, page: 2 }, 20)).rows).toHaveLength(4);
    expect((await visitor().sermons({ ...all, page: 9 }, 20)).rows).toEqual([]);
  });

  it("filters by series, speaker, language and accent-insensitive search", async () => {
    const bySeries = await visitor().sermons({ ...all, series: "serie-1" }, 50);
    expect(bySeries.total).toBeGreaterThan(0);
    expect(new Set(bySeries.rows.map((row) => row.series_id)).size).toBe(1);
    expect((await visitor().sermons({ ...all, series: "serie-3" }, 50)).total).toBe(0); // draft series
    expect((await visitor().sermons({ ...all, speaker: "[Orateur A]" }, 50)).rows.every((row) => row.speaker_name === "[Orateur A]")).toBe(true);
    expect((await visitor().sermons({ ...all, language: "en" }, 50)).rows.every((row) => row.language === "en")).toBe(true);
    expect((await visitor().sermons({ ...all, q: "PREDICATION 12" }, 50)).rows.map((row) => row.slug)).toEqual(["predication-12"]);
    expect((await visitor().sermons({ ...all, q: "introuvable" }, 50)).total).toBe(0);
  });

  it("hides drafts, scheduled pages, archived pages and internal events", async () => {
    expect(await visitor().sermonBySlug("predication-26")).toBeNull(); // draft
    expect(await visitor().pageBySlug("terms")).toBeNull(); // draft
    expect(await visitor().pageBySlug("page-programmee")).toBeNull(); // publish_at in the future
    expect(await visitor().pageBySlug("ancienne-page")).toBeNull(); // archived
    expect((await visitor().pageBySlug("about"))?.status).toBe("published");
    expect((await visitor().events()).map((event) => event.slug)).not.toContain("evenement-brouillon");

    const build = rowBuilder("o", "2026-12-01T00:00:00Z");
    const internal = build.event({ id: "i", slug: "interne", title: { fr: "Interne" }, starts_at: "2027-01-01T00:00:00Z", is_public: false });
    expect(await visitor({ ...EMPTY_DATASET, events: [internal] }).eventBySlug("interne")).toBeNull();
  });

  it("publishes a scheduled page once its time has come", async () => {
    const later = createMemorySource(DEMO_DATASET, "public", () => new Date("2027-02-01T05:00:00Z"));
    expect((await later.pageBySlug("page-programmee"))?.slug).toBe("page-programmee");
  });

  it("applies the announcement window and navigation visibility", async () => {
    const build = rowBuilder("o", "2026-12-01T00:00:00Z");
    const data = {
      ...EMPTY_DATASET,
      announcements: [
        build.announcement({ id: "now", title: { fr: "En cours" }, starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" }),
        build.announcement({ id: "past", title: { fr: "Finie" }, ends_at: "2026-12-10T00:00:00Z" }),
        build.announcement({ id: "soon", title: { fr: "Bientôt" }, starts_at: "2026-12-25T00:00:00Z" }),
      ],
    };
    expect((await visitor(data).announcements()).map((item) => item.id)).toEqual(["now"]);
    expect((await visitor().navigation()).every((item) => item.is_visible)).toBe(true);
    expect((await staff.navigation()).some((item) => !item.is_visible)).toBe(true);
  });
});

describe("staff view", () => {
  it("lists every status and finds rows and revisions by id", async () => {
    const pages = await staff.list("website_pages");
    expect(new Set(pages.map((page) => page.status))).toEqual(new Set(["draft", "in_review", "published", "archived"]));
    const about = pages.find((page) => page.slug === "about")!;
    expect((await staff.byId("website_pages", about.id))?.slug).toBe("about");
    expect((await staff.revisions("website_pages", about.id)).map((revision) => revision.action)).toEqual(["publish", "approve", "submit"]);
    expect(await staff.byId("sermons", about.id)).toBeNull();
  });
});

describe("pilot church dataset", () => {
  it("contains exactly what the content files contain", async () => {
    const source = visitor(SLM_DATASET);
    const profile = (await source.profile())!;
    expect(profile.welcome_headline).toEqual(content.hero.headline);
    expect(profile.phone).toBe(content.contact.phone);
    expect([profile.brand_primary, profile.brand_accent]).toEqual([archive.brand.primary, archive.brand.accent]);
    expect(profile.logo_media_id).toBe(archive.images.logo);
    expect(profile.hero_media_id).toBe(archive.images.hero);
    expect(profile.social).toMatchObject({ maps: archive.links.maps });

    const slots = await source.serviceSchedules();
    expect(slots.filter((slot) => slot.is_main).map((slot) => [slot.weekday, slot.start_time, slot.end_time])).toEqual([
      [0, "07:30:00", "09:45:00"],
      [0, "10:00:00", "12:30:00"],
    ]);
    // Youth service, five mornings of intercession, teaching, sisters' meeting, fasting and prayer.
    expect(slots.filter((slot) => !slot.is_main)).toHaveLength(9);
    expect(profile).toMatchObject({
      address_i18n: content.location.address,
      landmark: content.location.landmark,
      pastor_name_i18n: content.pastors.names,
      pastor_message: null,
    });

    const sermons = await source.sermons(all, 20);
    expect(sermons.rows.map((row) => [row.slug, row.speaker_name, row.preached_on])).toEqual([
      ["les-armes-spirituelles", "Pasteur Jacques Cremer", "2026-10-30"],
      ["les-quatre-types-de-batailles", "Pasteur Jacques Cremer", "2026-10-29"],
      ["ce-que-tu-vois-n-est-pas-tout", "Pasteur Jacques Cremer", "2026-10-28"],
      // The source gives only a month for this one: no day is invented.
      ["le-leadership-des-ouvriers-dans-une-eglise-locale", "Pasteur Jacques Cremer", null],
    ]);
    expect(sermons.rows.every((row) => row.audio_url === null)).toBe(true);
    expect((await source.series()).map((row) => row.slug)).toEqual(["les-batailles-spirituelles", "servir-dans-la-vision-du-pere"]);
    expect((await source.sermons({ ...all, series: "les-batailles-spirituelles" }, 20)).total).toBe(3);

    const events = await source.events();
    expect(events.map((event) => event.slug)).toEqual([
      "semaine-speciale-de-priere",
      "seminaire-eschatologique",
      "men-of-impact-sans-tabou",
      "culte-des-familles",
      "marathon-de-priere",
    ]);
    expect(events.at(-1)).toMatchObject({ title: { fr: "Marathon de prière" }, venue: null, is_all_day: true, image_media_id: null });

    const pages = await source.pages("page", 1, 50);
    expect(pages.rows.map((page) => page.slug).sort()).toEqual(
      [...archive.sections.departments_items.map((item) => item.page), "appointment", "giving"].sort(),
    );
    expect(await source.navigation()).toEqual([]);
  });

  it("serves every image from a small static file that exists, with alt text in both languages", async () => {
    const assets = await visitor(SLM_DATASET).media(SLM_DATASET.media.map((asset) => asset.id));
    expect(assets).toHaveLength(media.images.length);
    // The stored file is the largest size served: next/image scales it down per screen (docs/public-site-design.md).
    const budget: Record<string, number> = { hero: 150_000, band: 130_000, card: 60_000, cover: 40_000 };
    for (const image of media.images) {
      const file = resolve(process.cwd(), "public", image.static_path.slice(1));
      expect(existsSync(file), image.static_path).toBe(true);
      expect(statSync(file).size).toBe(image.bytes);
      expect(image.bytes).toBeLessThanOrEqual(budget[image.kind] ?? 70_000);
      expect(image.alt.fr.length).toBeGreaterThan(10);
      expect(image.alt.en.length).toBeGreaterThan(10);
    }
    const hero = assets.find((asset) => asset.id === archive.images.hero)!;
    expect(mapMedia(hero, "en", null)).toMatchObject({ src: "/churches/slm/hero-crowd.webp", width: 1400, height: 737 });
  });

  it("refers only to images, series and pages that exist", () => {
    const ids = new Set(SLM_DATASET.media.map((asset) => asset.id));
    const used = [
      ...SLM_DATASET.sermons.map((row) => row.thumbnail_media_id),
      ...SLM_DATASET.events.map((row) => row.image_media_id),
      ...SLM_DATASET.pages.map((row) => row.og_image_media_id),
      ...archive.sections.departments_items.map((item) => item.image || null),
      ...archive.sections.magazine.issues.map((issue) => issue.image),
      ...archive.sections.gallery.albums.flatMap((album) => album.photos.map((photo) => photo.image)),
      archive.sections.about_page.image,
      archive.sections.about_page.leadership.image,
      ...Object.values(archive.sections.appearance.photos),
      ...Object.values(archive.sections.appearance.headers),
    ].filter((id): id is string => id !== null);
    expect(used.filter((id) => !ids.has(id))).toEqual([]);
    expect(SLM_DATASET.sermons.every((row) => row.series_id !== null)).toBe(true);
    const slugs = new Set(SLM_DATASET.pages.map((page) => page.slug));
    expect(archive.sections.departments_items.filter((item) => !slugs.has(item.page))).toEqual([]);
  });

  it("keeps giving information-only: no account, wallet or card number", () => {
    const giving = SLM_DATASET.pages.find((page) => page.slug === "giving")!;
    const body = Object.values(giving.body as Record<string, string>).join(" ");
    // The only digits are the church office's public phone number and the verse reference.
    expect(body.replace(/\+?243[\d ]+/g, "").match(/\d{6,}/g)).toBeNull();
    expect(body).not.toMatch(/iban|swift|rib\b/i);
  });
});

describe("appearance of the public site", () => {
  it("gives the pilot church the cinematic theme and a photograph for its sections and page headers", async () => {
    const { appearance } = mapSections(await visitor(SLM_DATASET).sections());
    expect(appearance).toEqual(archive.sections.appearance);
    expect(appearance?.theme).toBe("cinematic");
    expect(Object.keys(appearance!.headers)).toEqual(expect.arrayContaining(["about", "ministries", "sermons", "events", "visit", "contact", "gallery"]));
  });

  it("falls back to the default theme and no photographs when a church has not chosen", () => {
    expect(mapSections([{ code: "appearance", content: {} }]).appearance).toEqual({ theme: "cinematic", photos: {}, headers: {} });
    expect(mapSections([{ code: "appearance", content: { theme: "neon" } }]).appearance?.theme).toBe("cinematic");
    expect(mapSections([{ code: "appearance", content: { theme: "paper" } }]).appearance?.theme).toBe("paper");
    expect(mapSections([]).appearance).toBeNull();
  });
});

describe("homepage sections", () => {
  it("gives the pilot church its sections, exactly as in the content files", async () => {
    const sections = mapSections(await visitor(SLM_DATASET).sections());
    expect(sections.hero).toEqual({ eyebrow: content.hero.eyebrow, actions: content.hero.actions });
    expect(sections.about).toEqual({ church_description: content.pastors.church_description });
    expect(sections.vision).toEqual(content.vision);
    expect(sections.mission).toEqual(content.mission);
    expect(sections.mission?.pillars).toHaveLength(4);
    expect(sections.departments).toMatchObject(content.departments);
    expect(sections.departments?.items).toHaveLength(9);
    expect(sections.departments?.items.map((item) => item.page)).toContain("men-of-impact");
    // One department has no photo: its picture in the source could not be told apart from stock imagery.
    expect(sections.departments?.items.filter((item) => !item.image).map((item) => item.page)).toEqual(["ecole-du-dimanche"]);
    expect(sections.magazine).toMatchObject(content.magazine);
    expect(sections.magazine?.issues.map((issue) => issue.number)).toEqual([2, 1]);
    expect(sections.about_page?.beliefs?.items).toHaveLength(6);
    expect(sections.about_page?.covenant?.reference).toEqual({ fr: "Psaume 84 : 7", en: "Psalm 84:6" });
    expect(sections.gallery?.albums.map((album) => album.photos.length)).toEqual([5, 5, 2]);
    expect(sections.closing_call).toEqual(content.closing_call);
    expect(sections.footer).toEqual({
      tagline: content.organization.tagline,
      verse: content.organization.footer_verse,
      city: content.organization.city,
    });
  });

  it("hides a section from visitors when it is not visible, and shows it to staff", async () => {
    expect((await visitor().sections()).map((row) => row.code)).not.toContain("magazine");
    expect(mapSections(await visitor().sections()).magazine).toBeNull();
    expect((await staff.sections()).map((row) => row.code)).toContain("magazine");
  });

  it("treats unknown codes and unreadable content as absent", () => {
    const sections = mapSections([
      { code: "something_new", content: { a: 1 } },
      { code: "vision", content: "not an object" },
      { code: "hero", content: {} },
    ]);
    expect(sections.vision).toBeNull();
    expect(sections.hero).toEqual({ eyebrow: {}, actions: [] });
    expect(sections.mission).toBeNull();
  });

  it("lists public branches with the headquarters first", async () => {
    expect((await visitor().branches()).map((branch) => branch.is_headquarters)).toEqual([true, false, false]);
    expect(await visitor(EMPTY_DATASET).branches()).toEqual([]);
  });
});

describe("database import of the pilot church", () => {
  const data = buildImportData(content, archive, media);
  const pick = <T extends object>(row: T, like: object) => Object.fromEntries(Object.keys(like).map((key) => [key, (row as Record<string, unknown>)[key]]));

  it("loads the same rows the site serves without a database", () => {
    const { profile, schedules, sections, series, sermons, events, pages } = SLM_DATASET;
    expect(profile).toMatchObject(data.profile);
    expect(schedules.map((row) => pick(row, data.schedules[0]))).toEqual(data.schedules);
    expect(sections.map(({ code, content: body, position }) => ({ code, content: body, position }))).toEqual(data.sections);
    expect(series.map(({ slug, title }) => ({ slug, title }))).toEqual(data.series);
    expect(sermons).toHaveLength(data.sermons.length);
    sermons.forEach((row, index) => {
      const { series: seriesSlug, thumbnail, ...rest } = data.sermons[index];
      expect(row).toMatchObject({ ...rest, thumbnail_media_id: thumbnail });
      expect(series.find((item) => item.id === row.series_id)?.slug).toBe(seriesSlug);
    });
    expect(events).toHaveLength(data.events.length);
    events.forEach((row, index) => {
      const { image, ...rest } = data.events[index];
      expect(row).toMatchObject({ ...rest, image_media_id: image });
    });
    expect(pages).toHaveLength(data.pages.length);
    pages.forEach((row, index) => {
      const { image, ...rest } = data.pages[index];
      expect(row).toMatchObject({ ...rest, og_image_media_id: image, page_type: "page", status: "published" });
    });
    expect(sermons.map((row) => row.slug)).not.toContain(data.superseded_sermons[0]);
  });

  it("stores sections the app can read back unchanged", () => {
    for (const section of data.sections) {
      const parsed = isSectionCode(section.code)
        ? parseSection(section.code, section.content)
        : PAGE_SECTION_SCHEMAS[section.code as PageSectionCode].parse(section.content);
      expect(parsed, section.code).toEqual(section.content);
    }
  });

  it("is up to date: the committed SQL file is what the script generates", () => {
    expect(readFileSync(OUTPUT_FILE, "utf8")).toBe(buildImportSql(data));
  });

  it("writes every French and English text of the file into the SQL", () => {
    const sql = buildImportSql(data);
    const texts: string[] = [];
    const collect = (value: unknown, key = "") => {
      if (key === "_source" || key === "existing_site_sections") return;
      if (typeof value === "string") texts.push(value);
      else if (Array.isArray(value)) value.forEach((item) => collect(item));
      else if (typeof value === "object" && value !== null) Object.entries(value).forEach(([name, item]) => collect(item, name));
    };
    collect(content);
    collect(archive.sections);
    collect(archive.pages);
    collect(archive.sermons);
    collect(archive.events);
    // Dates are stored as dates. The homepage's one-line "latest message" is superseded by the messages of its series.
    const superseded: string[] = [...Object.values(content.latest_message.title), content.latest_message.speaker];
    const stored = texts.filter(
      (value) =>
        !/^\d{4}-\d{2}-\d{2}(T[\d:+]+)?( to \d{4}-\d{2}-\d{2})?$/.test(value) &&
        value !== content.organization.name &&
        (!superseded.includes(value) || value === content.latest_message.speaker),
    );
    const missing = stored.filter((value) => !sql.includes(JSON.stringify(value).slice(1, -1).replaceAll("'", "''")) && !sql.includes(value.replaceAll("'", "''")));
    expect(missing).toEqual([]);
  });
});

describe("helpers", () => {
  it("builds slugs the database accepts", () => {
    expect(slugify("Marathon de prière")).toBe("marathon-de-priere");
    expect(slugify("  L’Évangile — aujourd’hui !  ")).toBe("l-evangile-aujourd-hui");
    expect(slugify("x".repeat(200))).toHaveLength(120);
  });

  it("cleans a search term for a PostgREST filter", () => {
    expect(searchTerm("  foi, (espérance).*%  ")).toBe("foi espérance");
    expect(searchTerm("a".repeat(200))).toHaveLength(80);
  });
});

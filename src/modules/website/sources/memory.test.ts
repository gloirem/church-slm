import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import content from "../../../../content/slm/site-content.json";
import { buildImportData, buildImportSql, OUTPUT_FILE } from "../../../../scripts/build-slm-import.mjs";
import { isSectionCode, mapSections, parseSection, type SectionCode } from "../sections";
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
  it("contains exactly what the content file contains", async () => {
    const source = visitor(SLM_DATASET);
    const profile = (await source.profile())!;
    expect(profile.welcome_headline).toEqual(content.hero.headline);
    expect(profile.phone).toBe(content.contact.phone);
    expect(profile.brand_primary).toBeNull();
    expect(profile.logo_media_id).toBeNull();

    const slots = await source.serviceSchedules();
    expect(slots.map((slot) => [slot.weekday, slot.start_time])).toEqual([[0, "07:30:00"], [0, "10:00:00"]]);
    expect(slots.map((slot) => slot.end_time)).toEqual(["09:45:00", "12:30:00"]);
    expect(profile).toMatchObject({
      address_i18n: content.location.address,
      landmark: content.location.landmark,
      pastor_name_i18n: content.pastors.names,
      pastor_message: null,
    });

    const sermons = await source.sermons(all, 20);
    expect(sermons.rows.map((row) => [row.slug, row.speaker_name, row.preached_on, row.video_url, row.audio_url])).toEqual([
      ["les-batailles-spirituelles", "Pasteur Jacques Cremer", "2026-10-28", null, null],
    ]);
    const [event] = await source.events();
    expect(event).toMatchObject({ slug: "marathon-de-priere", title: { fr: "Marathon de prière" }, venue: null, is_all_day: true });
    expect((await source.pages("page", 1, 50)).total).toBe(0);
    expect(await source.navigation()).toEqual([]);
  });
});

describe("homepage sections", () => {
  it("gives the pilot church its eight sections, exactly as in the content file", async () => {
    const sections = mapSections(await visitor(SLM_DATASET).sections());
    expect(sections.hero).toEqual({ eyebrow: content.hero.eyebrow, actions: content.hero.actions });
    expect(sections.about).toEqual({ church_description: content.pastors.church_description });
    expect(sections.vision).toEqual(content.vision);
    expect(sections.mission).toEqual(content.mission);
    expect(sections.mission?.pillars).toHaveLength(4);
    expect(sections.departments).toEqual(content.departments);
    expect(sections.departments?.items).toHaveLength(9);
    expect(sections.magazine).toEqual(content.magazine);
    expect(sections.magazine?.issues.map((issue) => issue.number)).toEqual([2, 1]);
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
  const data = buildImportData(content);

  it("loads the same rows the site serves without a database", () => {
    const { profile, schedules, sections, sermons, events } = SLM_DATASET;
    expect(profile).toMatchObject(data.profile);
    expect(schedules.map(({ weekday, start_time, end_time, label, position }) => ({ weekday, start_time, end_time, label, position }))).toEqual(data.schedules);
    expect(sections.map(({ code, content: body, position }) => ({ code, content: body, position }))).toEqual(data.sections);
    expect(sermons).toHaveLength(1);
    expect(sermons[0]).toMatchObject(data.sermon);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject(data.event);
  });

  it("stores sections the app can read back unchanged", () => {
    for (const section of data.sections) {
      expect(isSectionCode(section.code)).toBe(true);
      expect(parseSection(section.code as SectionCode, section.content)).toEqual(section.content);
    }
  });

  it("is up to date: the committed SQL file is what the script generates", () => {
    expect(readFileSync(OUTPUT_FILE, "utf8")).toBe(buildImportSql(content));
  });

  it("writes every French and English text of the file into the SQL", () => {
    const sql = buildImportSql(content);
    const texts: string[] = [];
    const collect = (value: unknown, key = "") => {
      if (key === "_source" || key === "existing_site_sections") return;
      if (typeof value === "string") texts.push(value);
      else if (Array.isArray(value)) value.forEach((item) => collect(item));
      else if (typeof value === "object" && value !== null) Object.entries(value).forEach(([name, item]) => collect(item, name));
    };
    collect(content);
    // Dates are stored as dates, the first day of the message only (see the SQL header).
    const stored = texts.filter((value) => !/^\d{4}-\d{2}-\d{2}( to \d{4}-\d{2}-\d{2})?$/.test(value) && value !== content.organization.name);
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

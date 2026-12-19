import { describe, expect, it } from "vitest";
import { isAdminRoute } from "@/modules/admin/sections";
import { collectionSchema, contentFormValues, validateContent } from "./collections";
import { SLM_DATASET } from "@/modules/website/sources/slm";
import { SECTION_CODES } from "@/modules/website/sections";
import { effectivePermissions } from "./permissions";
import { editorRowCount, parseSectionForm, SECTION_FORMS, sectionFormValues } from "./section-forms";
import { fieldErrors, inquiryUpdateSchema, mediaSchema, navItemSchema, profileSchema, serviceTimeSchema } from "./schemas";
import { availableTransitions, canEditContent, CMS_PERMISSIONS, type CmsPermission } from "./workflow";

const ZONE = "Africa/Lubumbashi";
const holds = (...permissions: CmsPermission[]) => (permission: CmsPermission) => permissions.includes(permission);
const author = holds("cms.view", "cms.create");
const editor = holds("cms.view", "cms.create", "cms.edit", "cms.approve");
const publisher = holds("cms.view", "cms.publish", "cms.archive");
const admin = holds(...CMS_PERMISSIONS);
const actions = (...args: Parameters<typeof availableTransitions>) => availableTransitions(...args).map((item) => item.action);

describe("workflow offered by the interface", () => {
  const own = { isOwner: true, skipReview: false };
  const other = { isOwner: false, skipReview: false };

  it("lets authors submit only their own drafts", () => {
    expect(actions("draft", author, own)).toEqual(["submit"]);
    expect(actions("draft", author, other)).toEqual([]);
    expect(canEditContent("draft", author, true)).toBe(true);
    expect(canEditContent("draft", author, false)).toBe(false);
  });

  it("lets editors approve or return, never publish", () => {
    expect(actions("draft", editor, other)).toEqual(["submit"]);
    expect(actions("in_review", editor, other)).toEqual(["approve", "return"]);
    expect(actions("approved", editor, other)).toEqual(["return"]);
    expect(actions("published", editor, other)).toEqual([]);
  });

  it("lets publishers publish approved content, unpublish and archive", () => {
    expect(actions("approved", publisher, other)).toEqual(["publish", "return", "archive"]);
    expect(actions("published", publisher, other)).toEqual(["unpublish", "archive"]);
    expect(actions("archived", publisher, other)).toEqual(["restore"]);
    expect(actions("draft", publisher, other)).toEqual(["archive"]);
  });

  it("offers direct publishing only when the church skips review", () => {
    expect(actions("draft", admin, other)).toEqual(["submit", "archive"]);
    expect(actions("draft", admin, { isOwner: false, skipReview: true })).toEqual(["submit", "publish", "archive"]);
  });

  it("locks content that is not a draft", () => {
    for (const status of ["in_review", "approved", "published", "archived"] as const) {
      expect(canEditContent(status, admin, true)).toBe(false);
    }
  });
});

describe("content forms", () => {
  const page = {
    title_fr: " Notre histoire ",
    title_en: "",
    excerpt_fr: "",
    excerpt_en: "",
    body_fr: "## Titre",
    body_en: "",
    slug: "notre-histoire",
    page_type: "page",
    publish_at: "2027-02-01T06:00",
    seo_title_fr: "",
    seo_title_en: "",
    seo_description_fr: "",
    seo_description_en: "",
    noindex: "on",
  };

  it("turns a valid page into database columns", () => {
    const result = validateContent("pages", page, ZONE);
    expect(result).toEqual({
      ok: true,
      row: {
        title: { fr: "Notre histoire" },
        excerpt: null,
        body: { fr: "## Titre" },
        slug: "notre-histoire",
        page_type: "page",
        publish_at: "2027-02-01T04:00:00.000Z",
        seo_title: null,
        seo_description: null,
        noindex: true,
      },
    });
  });

  it("never lets a form set status or ownership", () => {
    const result = validateContent("pages", { ...page, status: "published", organization_id: "x", created_by: "y" }, ZONE);
    expect(result.ok && Object.keys(result.row)).not.toEqual(expect.arrayContaining(["status", "organization_id", "created_by"]));
  });

  it("reports the French title, the slug and the type", () => {
    const result = validateContent("pages", { ...page, title_fr: " ", slug: "Notre Histoire", page_type: "blog" }, ZONE);
    expect(result).toEqual({ ok: false, fields: { title_fr: "frRequired", slug: "slugInvalid", page_type: "optionInvalid" } });
  });

  it("validates sermons: links, lists and series", () => {
    const sermon = {
      title_fr: "Espoir",
      slug: "espoir",
      language: "fr",
      series_id: "",
      scripture_refs: "Matthieu 5:13-16, Jean 8:12,, Jean 8:12",
      topics: "",
      video_url: "https://youtu.be/abcdefghijk",
      audio_url: "",
      preached_on: "2026-10-28",
    };
    const result = validateContent("sermons", sermon, ZONE);
    expect(result.ok && result.row).toMatchObject({
      scripture_refs: ["Matthieu 5:13-16", "Jean 8:12"],
      topics: [],
      series_id: null,
      audio_url: null,
      speaker_name: null,
      description: null,
    });
    expect(validateContent("sermons", { ...sermon, video_url: "http://insecure.example/v", series_id: "abc" }, ZONE)).toEqual({
      ok: false,
      fields: { video_url: "urlInvalid", series_id: "optionInvalid" },
    });
  });

  it("validates events: required start, end after start, capacity", () => {
    const event = { title_fr: "Fête", slug: "fete", starts_at: "2027-01-10T09:00", ends_at: "2027-01-10T12:30", capacity: "200", is_public: "on" };
    expect(validateContent("events", event, ZONE)).toMatchObject({
      ok: true,
      row: { starts_at: "2027-01-10T07:00:00.000Z", ends_at: "2027-01-10T10:30:00.000Z", capacity: 200, is_public: true, registration_open: false },
    });
    expect(validateContent("events", { ...event, ends_at: "2027-01-10T08:00" }, ZONE)).toEqual({ ok: false, fields: { ends_at: "endBeforeStart" } });
    expect(validateContent("events", { ...event, starts_at: "", capacity: "-3" }, ZONE)).toEqual({
      ok: false,
      fields: { starts_at: "dateInvalid", capacity: "numberInvalid" },
    });
  });

  it("rejects text beyond the limits", () => {
    expect(collectionSchema("announcements").safeParse({ title_fr: "x".repeat(201) }).success).toBe(false);
  });

  it("fills a form from a stored row and back without change", () => {
    const first = validateContent("pages", page, ZONE);
    if (!first.ok) throw new Error("expected a valid page");
    const values = contentFormValues("pages", first.row, ZONE);
    expect(values).toMatchObject({ title_fr: "Notre histoire", title_en: "", publish_at: "2027-02-01T06:00", noindex: true });
    const again = validateContent("pages", { ...(values as Record<string, string>), noindex: "on" }, ZONE);
    expect(again).toEqual(first);
    expect(contentFormValues("events", null, ZONE)).toMatchObject({ is_public: true, registration_open: false, starts_at: "" });
  });
});

describe("settings forms", () => {
  it("validates service times", () => {
    expect(serviceTimeSchema.parse({ weekday: "0", start_time: "07:30", label_fr: "Premier culte", label_en: "", is_active: "on" })).toEqual({
      weekday: 0,
      start_time: "07:30",
      end_time: null,
      label: { fr: "Premier culte" },
      is_active: true,
    });
    expect(serviceTimeSchema.parse({ weekday: "0", start_time: "07:30", end_time: "09:45" }).end_time).toBe("09:45");
    for (const end_time of ["07:30", "07:00", "9h45"]) {
      const refused = serviceTimeSchema.safeParse({ weekday: "0", start_time: "07:30", end_time });
      expect(!refused.success && fieldErrors(refused.error)).toEqual({ end_time: end_time === "9h45" ? "timeInvalid" : "endBeforeStart" });
    }
    const bad = serviceTimeSchema.safeParse({ weekday: "7", start_time: "7h30" });
    expect(!bad.success && fieldErrors(bad.error)).toEqual({ weekday: "optionInvalid", start_time: "timeInvalid" });
  });

  it("accepts only safe navigation links", () => {
    const item = { location: "header", label_fr: "Contact", label_en: "", is_visible: "on" };
    for (const href of ["/", "/contact", "https://example.org/a", "mailto:a@example.org", "tel:+243900000000"]) {
      expect(navItemSchema.safeParse({ ...item, href }).success).toBe(true);
    }
    for (const href of ["javascript:alert(1)", "//evil.example", "http://insecure.example", "contact", "/a b", ""]) {
      expect(navItemSchema.safeParse({ ...item, href }).success).toBe(false);
    }
    expect(navItemSchema.safeParse({ ...item, href: "/contact", label_fr: "" }).success).toBe(false);
    expect(navItemSchema.parse({ ...item, href: "/contact", is_visible: undefined }).is_visible).toBe(false);
  });

  it("validates the public profile and brand colours", () => {
    const parsed = profileSchema.parse({
      welcome_headline_fr: "Bienvenue",
      pastor_name_fr: "Pasteurs A et B",
      pastor_name_en: "Pastors A and B",
      address_fr: "1, rue Test",
      landmark_en: "Behind the town hall",
      phone: "+243 974 280 960",
      email: "",
      facebook: "https://facebook.com/x",
      youtube: "",
      brand_primary: "#1F6F5C",
      brand_accent: "",
      logo_media_id: "",
    });
    expect(parsed).toMatchObject({
      welcome_headline: { fr: "Bienvenue" },
      welcome_message: null,
      pastor_name: "Pasteurs A et B",
      pastor_name_i18n: { fr: "Pasteurs A et B", en: "Pastors A and B" },
      address: "1, rue Test",
      address_i18n: { fr: "1, rue Test" },
      landmark: { en: "Behind the town hall" },
      email: null,
      social: { facebook: "https://facebook.com/x" },
      brand_primary: "#1F6F5C",
      brand_accent: null,
      logo_media_id: null,
    });
    const bad = profileSchema.safeParse({ brand_primary: "green", email: "a@", phone: "abc", youtube: "youtube.com/x", hero_media_id: "1" });
    expect(!bad.success && fieldErrors(bad.error)).toEqual({
      brand_primary: "colourInvalid",
      email: "emailInvalid",
      phone: "phoneInvalid",
      youtube: "urlInvalid",
      hero_media_id: "optionInvalid",
    });
  });

  it("validates enquiry follow-up and uploads", () => {
    expect(inquiryUpdateSchema.parse({ status: "closed" })).toEqual({ status: "closed", assign: "keep" });
    expect(inquiryUpdateSchema.safeParse({ status: "deleted" }).success).toBe(false);

    const image = new File([new Uint8Array(10)], "a.png", { type: "image/png" });
    expect(mediaSchema.parse({ file: image, alt_fr: "Logo", width: "120", height: "" })).toMatchObject({ alt_fr: "Logo", width: 120, height: undefined });
    const svg = mediaSchema.safeParse({ file: new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }) });
    expect(!svg.success && fieldErrors(svg.error)).toEqual({ file: "fileType" });
    const missing = mediaSchema.safeParse({ file: null });
    expect(!missing.success && fieldErrors(missing.error)).toEqual({ file: "fileRequired" });
  });
});

describe("homepage section forms", () => {
  const stored = Object.fromEntries(SLM_DATASET.sections.map((row) => [row.code, row.content]));

  it("fill a form from every stored section and read it back without change", () => {
    for (const code of SECTION_CODES) {
      const parsed = parseSectionForm(code, sectionFormValues(code, stored[code]));
      expect(parsed, code).toEqual({ ok: true, content: stored[code] });
    }
  });

  it("offer spare rows, drop empty ones and keep the three button labels in place", () => {
    const departments = SECTION_FORMS.departments.find((field) => field.kind === "list")!;
    expect(editorRowCount(departments as never, stored.departments)).toBe(11);
    expect(editorRowCount(departments as never, null)).toBe(2);

    const values = sectionFormValues("mission", stored.mission);
    values.pillars_1_title_fr = "";
    values.pillars_1_title_en = "";
    values.pillars_1_text_fr = "";
    values.pillars_1_text_en = "";
    values.pillars_4_title_fr = "Servir";
    values.values_fr = "la foi\n\n  l’amour  ";
    const mission = parseSectionForm("mission", values);
    expect(mission.ok && mission.content.pillars.map((pillar) => pillar.title.fr)).toEqual(["Évangéliser", "Transformer la société", "Enseigner", "Servir"]);
    expect(mission.ok && mission.content.values.fr).toEqual(["la foi", "l’amour"]);

    const hero = parseSectionForm("hero", { eyebrow_fr: "Bienvenue", actions_2_fr: "Suivre en ligne" });
    expect(hero).toEqual({ ok: true, content: { eyebrow: { fr: "Bienvenue" }, actions: [{}, {}, { fr: "Suivre en ligne" }] } });
  });

  it("report what is not accepted, field by field", () => {
    expect(parseSectionForm("vision", { eyebrow_fr: "x".repeat(81) })).toEqual({ ok: false, fields: { eyebrow_fr: "tooLong" } });
    expect(parseSectionForm("magazine", { name: "NURU", issues_0_title_fr: "Titre", issues_0_number: "deux", issues_0_date: "novembre" })).toEqual({
      ok: false,
      fields: { issues_0_number: "numberInvalid", issues_0_date: "dateInvalid" },
    });
    expect(parseSectionForm("mission", { values_en: Array.from({ length: 9 }, (_, n) => `value ${n}`).join("\n") })).toEqual({
      ok: false,
      fields: { values_en: "tooLong" },
    });
  });
});

describe("permissions from the database", () => {
  it("sorts what my_permissions returned by scope and ignores other modules", () => {
    const grant = (permission_code: string, scope_type: string, branch_id: string | null = null) => ({ permission_code, scope_type, region_id: null, branch_id });
    const held = effectivePermissions([
      grant("cms.view", "organization"),
      grant("cms.publish", "branch", "b1"),
      grant("persons.view", "organization"),
      grant("cms.view", "branch", "b1"),
    ]);
    expect(held.any).toEqual(["cms.view", "cms.publish"]);
    expect(held.organization).toEqual(["cms.view"]);
    expect(effectivePermissions([])).toEqual({ any: [], organization: [] });
  });
});

describe("website manager routes", () => {
  it("exist only for churches with the website module", () => {
    const growth = { packageId: "growth" as const };
    for (const path of ["/app/website", "/app/website/sections", "/app/website/pages", "/app/website/pages/new", "/app/website/series/abc", "/app/website/service-times", "/app/website/media"]) {
      expect(isAdminRoute(growth, path)).toBe(true);
    }
    for (const path of ["/app/website/unknown", "/app/website/media/1", "/app/website/pages/1/2"]) {
      expect(isAdminRoute(growth, path)).toBe(false);
    }
    expect(isAdminRoute({ packageId: "entry" }, "/app/website")).toBe(false);
  });
});

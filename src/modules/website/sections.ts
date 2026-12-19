import * as z from "zod";
import { DEFAULT_PUBLIC_THEME, PUBLIC_THEMES } from "@/lib/tenant/types";

/**
 * Homepage sections stored in `website_sections` (one row per code and
 * church). The database keeps `content` as `jsonb`; its shape per code is
 * defined here and checked every time a row is read or written.
 */
export const SECTION_CODES = [
  "hero",
  "about",
  "vision",
  "mission",
  "departments",
  "magazine",
  "closing_call",
  "footer",
] as const;
export type SectionCode = (typeof SECTION_CODES)[number];

export function isSectionCode(value: string): value is SectionCode {
  return (SECTION_CODES as readonly string[]).includes(value);
}

/** Bilingual text; a missing value reads as empty. */
const text = z.object({ fr: z.string().optional(), en: z.string().optional() }).default({});

export const SECTION_SCHEMAS = {
  /** Headline and message of the hero are `welcome_headline` / `welcome_message` of the public profile. */
  hero: z.object({ eyebrow: text, actions: z.array(text).default([]) }),
  about: z.object({ church_description: text }),
  vision: z.object({ eyebrow: text, headline: text, text }),
  mission: z.object({
    eyebrow: text,
    headline: text,
    intro: text,
    pillars: z.array(z.object({ title: text, text })).default([]),
    values: z.object({ fr: z.array(z.string()).default([]), en: z.array(z.string()).default([]) }).default({ fr: [], en: [] }),
  }),
  departments: z.object({
    headline: text,
    intro: text,
    /** `page`: slug of the published page with the department's full text; `image`: a media id. Both may be empty. */
    items: z
      .array(z.object({ name: text, text, kind: text, when: text, page: z.string().default(""), image: z.string().default("") }))
      .default([]),
  }),
  magazine: z.object({
    name: z.string().default(""),
    description: text,
    /** `date` is "YYYY-MM". */
    issues: z
      .array(
        z.object({
          number: z.number().int().positive(),
          date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
          title: text,
          subtitle: text,
          /** What the issue takes up ("This issue takes up the teachings given …"). */
          summary: text,
          /** Cover: a media id, or empty. */
          image: z.string().default(""),
        }),
      )
      .default([]),
    /** Where to get the magazine. */
    note: text,
  }),
  closing_call: z.object({ eyebrow: text, headline: text }),
  footer: z.object({ tagline: text, verse: text, city: text }),
} as const satisfies Record<SectionCode, z.ZodType>;

export type SectionContent = { [Code in SectionCode]: z.infer<(typeof SECTION_SCHEMAS)[Code]> };
/** What may be written: fields with a default (image, page, note…) can be left out. */
export type SectionInput = { [Code in SectionCode]: z.input<(typeof SECTION_SCHEMAS)[Code]> };

const titledText = z.object({ title: text, text });

/**
 * Sections of other pages, stored in the same table under their own codes.
 * They are loaded by the content import and have NO editor in the CMS yet
 * (their shapes are nested): see DEVELOPMENT_STATUS.md.
 */
export const PAGE_SECTION_SCHEMAS = {
  /** The about page: who we are, story, covenant verse, beliefs, values, pastors. `image` values are media ids. */
  about_page: z.object({
    headline: text,
    intro: text,
    image: z.string().default(""),
    who: z.object({ eyebrow: text, headline: text, text }).optional(),
    story: z.object({ eyebrow: text, text }).optional(),
    covenant: z.object({ eyebrow: text, verse: text, reference: text }).optional(),
    beliefs: z.object({ eyebrow: text, headline: text, items: z.array(titledText.extend({ reference: text })).default([]) }).optional(),
    values: z.object({ eyebrow: text, headline: text, items: z.array(titledText).default([]) }).optional(),
    leadership: z.object({ eyebrow: text, headline: text, text, image: z.string().default("") }).optional(),
  }),
  /** The photo gallery: albums of photos (media ids) with their captions. */
  gallery: z.object({
    headline: text,
    intro: text,
    albums: z
      .array(
        z.object({
          id: z.string(),
          title: text,
          subtitle: text,
          photos: z.array(z.object({ image: z.string(), caption: text })).default([]),
        }),
      )
      .default([]),
  }),
  /**
   * Look of the public site. `theme`: see `PublicTheme`. `photos`: the photograph that leads a homepage
   * section (vision, mission, band, message, closing). `headers`: the photograph behind a page's header,
   * keyed by its route ("about", "sermons"…); a page without one uses the homepage photo, then a gradient.
   * Values are media ids.
   */
  appearance: z.object({
    theme: z.enum(PUBLIC_THEMES).catch(DEFAULT_PUBLIC_THEME).default(DEFAULT_PUBLIC_THEME),
    photos: z.record(z.string(), z.string()).default({}),
    headers: z.record(z.string(), z.string()).default({}),
  }),
} as const;
export type PageSectionCode = keyof typeof PAGE_SECTION_SCHEMAS;
export const PAGE_SECTION_CODES = Object.keys(PAGE_SECTION_SCHEMAS) as PageSectionCode[];
export type PageSectionContent = { [Code in PageSectionCode]: z.infer<(typeof PAGE_SECTION_SCHEMAS)[Code]> };

/** What a church published, section by section; `null` when a section is absent, hidden or unreadable. */
export type SiteSections = { [Code in SectionCode]: SectionContent[Code] | null } & {
  [Code in PageSectionCode]: PageSectionContent[Code] | null;
};

export const EMPTY_SECTIONS: SiteSections = {
  hero: null,
  about: null,
  vision: null,
  mission: null,
  departments: null,
  magazine: null,
  closing_call: null,
  footer: null,
  about_page: null,
  gallery: null,
  appearance: null,
};

export function parseSection<Code extends SectionCode>(code: Code, content: unknown): SectionContent[Code] | null {
  const parsed = SECTION_SCHEMAS[code].safeParse(content);
  return parsed.success ? (parsed.data as SectionContent[Code]) : null;
}

/** Rows of `website_sections` → sections by code. Unknown codes are ignored. */
export function mapSections(rows: readonly { code: string; content: unknown }[]): SiteSections {
  const sections: Record<string, unknown> = { ...EMPTY_SECTIONS };
  for (const row of rows) {
    if (isSectionCode(row.code)) sections[row.code] = parseSection(row.code, row.content);
    else if (row.code in PAGE_SECTION_SCHEMAS) {
      const parsed = PAGE_SECTION_SCHEMAS[row.code as PageSectionCode].safeParse(row.content);
      sections[row.code] = parsed.success ? parsed.data : null;
    }
  }
  return sections as SiteSections;
}

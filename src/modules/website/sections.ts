import * as z from "zod";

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
    items: z.array(z.object({ name: text, text })).default([]),
  }),
  magazine: z.object({
    name: z.string().default(""),
    description: text,
    /** `date` is "YYYY-MM". */
    issues: z
      .array(z.object({ number: z.number().int().positive(), date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), title: text }))
      .default([]),
  }),
  closing_call: z.object({ eyebrow: text, headline: text }),
  footer: z.object({ tagline: text, verse: text, city: text }),
} as const satisfies Record<SectionCode, z.ZodType>;

export type SectionContent = { [Code in SectionCode]: z.infer<(typeof SECTION_SCHEMAS)[Code]> };

/** What a church published, section by section; `null` when a section is absent, hidden or unreadable. */
export type SiteSections = { [Code in SectionCode]: SectionContent[Code] | null };

export const EMPTY_SECTIONS: SiteSections = {
  hero: null,
  about: null,
  vision: null,
  mission: null,
  departments: null,
  magazine: null,
  closing_call: null,
  footer: null,
};

export function parseSection<Code extends SectionCode>(code: Code, content: unknown): SectionContent[Code] | null {
  const parsed = SECTION_SCHEMAS[code].safeParse(content);
  return parsed.success ? (parsed.data as SectionContent[Code]) : null;
}

/** Rows of `website_sections` → sections by code. Unknown codes are ignored. */
export function mapSections(rows: readonly { code: string; content: unknown }[]): SiteSections {
  const sections: Record<string, unknown> = { ...EMPTY_SECTIONS };
  for (const row of rows) if (isSectionCode(row.code)) sections[row.code] = parseSection(row.code, row.content);
  return sections as SiteSections;
}

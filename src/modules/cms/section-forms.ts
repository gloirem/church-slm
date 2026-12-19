import { toI18n, type I18nText } from "@/lib/i18n-text";
import { SECTION_SCHEMAS, type SectionCode, type SectionContent } from "@/modules/website/sections";

/**
 * Editor forms of the homepage sections. One description per section drives
 * the screen, the form defaults and the validation, so the three cannot drift
 * apart. Field names are also the keys of `cms.sections.fields` messages
 * (`label` overrides the key where one name means two things).
 *
 * Form input names:
 *   text    `{name}_fr`, `{name}_en`
 *   plain   `{name}`
 *   lines   `{name}_fr`, `{name}_en` (one value per line)
 *   texts   `{name}_{i}_fr`, `{name}_{i}_en` (a fixed number of texts)
 *   list    `{name}_{i}_{sub}_fr|_en` for texts, `{name}_{i}_{sub}` otherwise
 */
export type ItemField =
  | { name: string; kind: "text"; max: number; long?: boolean }
  | { name: string; kind: "number" }
  /** A short technical value kept as typed: a page slug or a media id. Optional. */
  | { name: string; kind: "plain"; max: number }
  /** A month, "YYYY-MM". */
  | { name: string; kind: "month" };

export type SectionField =
  | { name: string; kind: "text"; max: number; long?: boolean; label?: string }
  | { name: string; kind: "plain"; max: number; label?: string }
  | { name: string; kind: "lines"; max: number; maxRows: number }
  | { name: string; kind: "texts"; count: number; max: number }
  | { name: string; kind: "list"; maxRows: number; item: ItemField[] };

const eyebrow: SectionField = { name: "eyebrow", kind: "text", max: 80 };
const headline: SectionField = { name: "headline", kind: "text", max: 160 };

export const SECTION_FORMS: Record<SectionCode, SectionField[]> = {
  hero: [eyebrow, { name: "actions", kind: "texts", count: 3, max: 40 }],
  about: [{ name: "church_description", kind: "text", max: 1200, long: true }],
  vision: [eyebrow, headline, { name: "text", kind: "text", max: 1200, long: true }],
  mission: [
    eyebrow,
    headline,
    { name: "intro", kind: "text", max: 600, long: true },
    {
      name: "pillars",
      kind: "list",
      maxRows: 8,
      item: [
        { name: "title", kind: "text", max: 80 },
        { name: "text", kind: "text", max: 400, long: true },
      ],
    },
    { name: "values", kind: "lines", max: 60, maxRows: 8 },
  ],
  departments: [
    headline,
    { name: "intro", kind: "text", max: 400, long: true },
    {
      name: "items",
      kind: "list",
      maxRows: 24,
      item: [
        { name: "name", kind: "text", max: 80 },
        { name: "text", kind: "text", max: 300, long: true },
        { name: "kind", kind: "text", max: 80 },
        { name: "when", kind: "text", max: 120 },
        { name: "page", kind: "plain", max: 120 },
        { name: "image", kind: "plain", max: 36 },
      ],
    },
  ],
  magazine: [
    { name: "name", kind: "plain", max: 60, label: "magazine_name" },
    { name: "description", kind: "text", max: 800, long: true },
    {
      name: "issues",
      kind: "list",
      maxRows: 24,
      item: [
        { name: "number", kind: "number" },
        { name: "date", kind: "month" },
        { name: "title", kind: "text", max: 160 },
        { name: "subtitle", kind: "text", max: 240 },
        { name: "summary", kind: "text", max: 600, long: true },
        { name: "image", kind: "plain", max: 36 },
      ],
    },
    { name: "note", kind: "text", max: 300, long: true },
  ],
  closing_call: [eyebrow, headline],
  footer: [
    { name: "tagline", kind: "text", max: 120 },
    { name: "verse", kind: "text", max: 200 },
    { name: "city", kind: "text", max: 120 },
  ],
};

/** Empty rows offered below the existing ones of a list. */
const SPARE_ROWS = 2;

type Values = Record<string, string>;
type Stored = Record<string, unknown>;

const asRecord = (value: unknown): Stored =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Stored) : {};
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const i18n = (value: unknown): I18nText => asRecord(value) as I18nText;

/** Rows the editor shows for a list: the stored ones plus spare empty rows, up to the maximum. */
export function editorRowCount(field: Extract<SectionField, { kind: "list" }>, content: unknown): number {
  return Math.min(field.maxRows, asArray(asRecord(content)[field.name]).length + SPARE_ROWS);
}

/** Form values of a stored section (or of an empty form), in the shape `parseSectionForm` reads back. */
export function sectionFormValues(code: SectionCode, content: unknown): Values {
  const stored = asRecord(content);
  const values: Values = {};
  const putText = (name: string, value: unknown) => {
    values[`${name}_fr`] = i18n(value).fr ?? "";
    values[`${name}_en`] = i18n(value).en ?? "";
  };

  for (const field of SECTION_FORMS[code]) {
    const value = stored[field.name];
    switch (field.kind) {
      case "text":
        putText(field.name, value);
        break;
      case "plain":
        values[field.name] = typeof value === "string" ? value : "";
        break;
      case "lines":
        for (const language of ["fr", "en"] as const) {
          values[`${field.name}_${language}`] = asArray(asRecord(value)[language]).join("\n");
        }
        break;
      case "texts":
        for (let index = 0; index < field.count; index++) putText(`${field.name}_${index}`, asArray(value)[index]);
        break;
      case "list": {
        const rows = asArray(value);
        for (let index = 0; index < editorRowCount(field, content); index++) {
          const row = asRecord(rows[index]);
          for (const sub of field.item) {
            const name = `${field.name}_${index}_${sub.name}`;
            if (sub.kind === "text") putText(name, row[sub.name]);
            else values[name] = row[sub.name] === undefined || row[sub.name] === null ? "" : String(row[sub.name]);
          }
        }
        break;
      }
    }
  }
  return values;
}

export type ParsedSection<Code extends SectionCode> =
  | { ok: true; content: SectionContent[Code] }
  | { ok: false; fields: Record<string, string> };

/**
 * Validates a submitted section form and builds the content stored in
 * `website_sections.content`. Error values are keys under `cms.errors`.
 * A list row left entirely empty is dropped.
 */
export function parseSectionForm<Code extends SectionCode>(code: Code, input: Values): ParsedSection<Code> {
  const errors: Record<string, string> = {};
  const content: Stored = {};
  const read = (name: string, max: number) => {
    const value = (input[name] ?? "").trim();
    if (value.length > max) errors[name] = "tooLong";
    return value;
  };
  const readText = (name: string, max: number): I18nText => toI18n(read(`${name}_fr`, max), read(`${name}_en`, max)) ?? {};
  const filled = (value: I18nText) => Boolean(value.fr || value.en);

  for (const field of SECTION_FORMS[code]) {
    switch (field.kind) {
      case "text":
        content[field.name] = readText(field.name, field.max);
        break;
      case "plain":
        content[field.name] = read(field.name, field.max);
        break;
      case "lines": {
        const lines = (language: "fr" | "en") => {
          const name = `${field.name}_${language}`;
          const items = (input[name] ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
          if (items.length > field.maxRows || items.some((item) => item.length > field.max)) errors[name] = "tooLong";
          return items;
        };
        content[field.name] = { fr: lines("fr"), en: lines("en") };
        break;
      }
      case "texts":
        content[field.name] = Array.from({ length: field.count }, (_, index) => readText(`${field.name}_${index}`, field.max));
        break;
      case "list": {
        const rows: Stored[] = [];
        for (let index = 0; index < field.maxRows; index++) {
          const row: Stored = {};
          const problems: Record<string, string> = {};
          let empty = true;
          for (const sub of field.item) {
            const name = `${field.name}_${index}_${sub.name}`;
            if (sub.kind === "text") {
              const value = readText(name, sub.max);
              row[sub.name] = value;
              if (filled(value)) empty = false;
              continue;
            }
            const value = (input[name] ?? "").trim();
            if (value) empty = false;
            if (sub.kind === "plain") {
              if (value.length > sub.max) problems[name] = "tooLong";
              row[sub.name] = value;
            } else if (sub.kind === "number") {
              if (!/^[1-9]\d{0,5}$/.test(value)) problems[name] = "numberInvalid";
              row[sub.name] = Number(value);
            } else {
              if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) problems[name] = "dateInvalid";
              row[sub.name] = value;
            }
          }
          if (empty) continue;
          Object.assign(errors, problems);
          rows.push(row);
        }
        content[field.name] = rows;
        break;
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, fields: errors };
  const checked = SECTION_SCHEMAS[code].safeParse(content);
  return checked.success ? { ok: true, content: checked.data as SectionContent[Code] } : { ok: false, fields: {} };
}

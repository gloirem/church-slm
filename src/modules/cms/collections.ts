import * as z from "zod";
import { toI18n } from "@/lib/i18n-text";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-time";
import type { WorkflowTable } from "@/services/supabase/types";
import { COLLECTION_KEYS, isCollectionKey, type CollectionKey } from "./areas";

export { COLLECTION_KEYS, isCollectionKey, type CollectionKey };

type Group = "content" | "details" | "seo";

export type Field =
  | { name: string; type: "i18n"; input: "text" | "textarea" | "markdown"; max: number; required?: boolean; group: Group }
  | { name: string; type: "text" | "slug" | "url" | "date" | "datetime" | "number" | "list"; required?: boolean; group: Group }
  | { name: string; type: "checkbox"; defaultValue: boolean; group: Group }
  | { name: string; type: "select"; options: readonly string[] | "series"; group: Group };

export interface Collection {
  table: WorkflowTable;
  fields: Field[];
}

const slug: Field = { name: "slug", type: "slug", required: true, group: "details" };
const title: Field = { name: "title", type: "i18n", input: "text", max: 200, required: true, group: "content" };

export const COLLECTIONS: Record<CollectionKey, Collection> = {
  pages: {
    table: "website_pages",
    fields: [
      title,
      { name: "excerpt", type: "i18n", input: "textarea", max: 500, group: "content" },
      { name: "body", type: "i18n", input: "markdown", max: 60_000, group: "content" },
      slug,
      { name: "page_type", type: "select", options: ["page", "article"], group: "details" },
      { name: "publish_at", type: "datetime", group: "details" },
      { name: "seo_title", type: "i18n", input: "text", max: 70, group: "seo" },
      { name: "seo_description", type: "i18n", input: "textarea", max: 200, group: "seo" },
      { name: "noindex", type: "checkbox", defaultValue: false, group: "seo" },
    ],
  },
  sermons: {
    table: "sermons",
    fields: [
      title,
      { name: "description", type: "i18n", input: "markdown", max: 20_000, group: "content" },
      slug,
      { name: "speaker_name", type: "text", group: "details" },
      { name: "preached_on", type: "date", group: "details" },
      { name: "series_id", type: "select", options: "series", group: "details" },
      { name: "language", type: "select", options: ["fr", "en", "other"], group: "details" },
      { name: "scripture_refs", type: "list", group: "details" },
      { name: "topics", type: "list", group: "details" },
      { name: "video_url", type: "url", group: "details" },
      { name: "audio_url", type: "url", group: "details" },
    ],
  },
  series: {
    table: "sermon_series",
    fields: [title, { name: "description", type: "i18n", input: "textarea", max: 2000, group: "content" }, slug],
  },
  events: {
    table: "events",
    fields: [
      title,
      { name: "description", type: "i18n", input: "markdown", max: 20_000, group: "content" },
      slug,
      { name: "starts_at", type: "datetime", required: true, group: "details" },
      { name: "ends_at", type: "datetime", group: "details" },
      { name: "is_all_day", type: "checkbox", defaultValue: false, group: "details" },
      { name: "venue", type: "text", group: "details" },
      { name: "capacity", type: "number", group: "details" },
      { name: "is_public", type: "checkbox", defaultValue: true, group: "details" },
      { name: "registration_open", type: "checkbox", defaultValue: false, group: "details" },
    ],
  },
  announcements: {
    table: "announcements",
    fields: [
      title,
      { name: "body", type: "i18n", input: "textarea", max: 2000, group: "content" },
      { name: "starts_at", type: "datetime", group: "details" },
      { name: "ends_at", type: "datetime", group: "details" },
    ],
  },
};

/** Error keys are messages under `cms.errors`. */
const text = (max: number) => z.string().trim().max(max, "tooLong").default("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fieldShape(field: Field): Record<string, z.ZodType<string>> {
  switch (field.type) {
    case "i18n":
      return {
        [`${field.name}_fr`]: field.required ? text(field.max).pipe(z.string().min(1, "frRequired")) : text(field.max),
        [`${field.name}_en`]: text(field.max),
      };
    case "slug":
      return { [field.name]: text(120).pipe(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slugInvalid")) };
    case "url":
      return { [field.name]: text(2000).pipe(z.string().regex(/^(https:\/\/\S+)?$/, "urlInvalid")) };
    case "date":
      return { [field.name]: text(10).pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")) };
    case "datetime":
      return {
        [field.name]: text(16).pipe(
          z.string().regex(field.required ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/ : /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/, "dateInvalid"),
        ),
      };
    case "number":
      return { [field.name]: text(9).pipe(z.string().regex(/^([1-9]\d*)?$/, "numberInvalid")) };
    case "select":
      return {
        [field.name]:
          field.options === "series"
            ? text(36).pipe(z.string().refine((value) => value === "" || UUID.test(value), "optionInvalid"))
            : text(40).pipe(z.string().refine((value) => (field.options as readonly string[]).includes(value), "optionInvalid")),
      };
    case "checkbox":
      return { [field.name]: text(5) };
    case "list":
      return { [field.name]: text(1000) };
    case "text":
      return { [field.name]: field.required ? text(200).pipe(z.string().min(1, "required")) : text(200) };
  }
}

export function collectionSchema(key: CollectionKey) {
  return z.object(Object.assign({}, ...COLLECTIONS[key].fields.map(fieldShape)) as Record<string, z.ZodType<string>>);
}

export type FieldErrors = Record<string, string>;
export type Validated = { ok: true; row: Record<string, unknown> } | { ok: false; fields: FieldErrors };

const splitList = (value: string) =>
  [...new Set(value.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean))].slice(0, 20);

/**
 * Validates submitted form values and turns them into database columns.
 * Dates typed in the church's time zone become UTC instants.
 */
export function validateContent(key: CollectionKey, input: Record<string, string>, timeZone: string): Validated {
  const parsed = collectionSchema(key).safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      fields: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message]).reverse()),
    };
  }

  const values = parsed.data;
  const row: Record<string, unknown> = {};
  for (const field of COLLECTIONS[key].fields) {
    const value = values[field.name] ?? "";
    switch (field.type) {
      case "i18n":
        row[field.name] = toI18n(values[`${field.name}_fr`], values[`${field.name}_en`]);
        break;
      case "datetime":
        row[field.name] = value ? fromZonedInput(value, timeZone) : null;
        break;
      case "number":
        row[field.name] = value ? Number(value) : null;
        break;
      case "checkbox":
        row[field.name] = value === "on";
        break;
      case "list":
        row[field.name] = splitList(value);
        break;
      case "select":
      case "slug":
        row[field.name] = field.type === "select" && field.options === "series" ? value || null : value;
        break;
      default:
        row[field.name] = value || null;
    }
  }

  const { starts_at: start, ends_at: end } = row as { starts_at?: string | null; ends_at?: string | null };
  if (start && end && new Date(end) <= new Date(start)) return { ok: false, fields: { ends_at: "endBeforeStart" } };
  return { ok: true, row };
}

/** Form values for an existing row, in the shape `validateContent` reads back. */
export function contentFormValues(
  key: CollectionKey,
  row: Record<string, unknown> | null,
  timeZone: string,
): Record<string, string | boolean> {
  const values: Record<string, string | boolean> = {};
  for (const field of COLLECTIONS[key].fields) {
    const value = row?.[field.name];
    switch (field.type) {
      case "i18n": {
        const texts = (value ?? {}) as { fr?: string; en?: string };
        values[`${field.name}_fr`] = texts.fr ?? "";
        values[`${field.name}_en`] = texts.en ?? "";
        break;
      }
      case "datetime":
        values[field.name] = toZonedInput((value as string | null) ?? null, timeZone);
        break;
      case "checkbox":
        values[field.name] = row ? Boolean(value) : field.defaultValue;
        break;
      case "list":
        values[field.name] = Array.isArray(value) ? value.join(", ") : "";
        break;
      case "select":
        values[field.name] = (value as string | null) ?? (field.options === "series" ? "" : field.options[0]);
        break;
      default:
        values[field.name] = value === null || value === undefined ? "" : String(value);
    }
  }
  return values;
}

/** Plain string values of a submitted form (files are ignored). */
export function readForm(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of formData.entries()) if (typeof value === "string") values[name] = value;
  return values;
}

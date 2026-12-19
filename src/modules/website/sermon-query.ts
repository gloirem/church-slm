import type { SermonLanguage, SermonQuery } from "./types";

export const SERMON_LANGUAGES: readonly SermonLanguage[] = ["fr", "en", "other"];

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Reads the library filters from the URL; anything unexpected becomes "no filter". */
export function parseSermonQuery(params: Params): SermonQuery {
  const language = first(params.language);
  const page = Number.parseInt(first(params.page), 10);
  return {
    q: first(params.q).trim().slice(0, 80),
    series: /^[a-z0-9-]{1,120}$/.test(first(params.series)) ? first(params.series) : "",
    speaker: first(params.speaker).trim().slice(0, 120),
    language: SERMON_LANGUAGES.includes(language as SermonLanguage) ? (language as SermonLanguage) : "",
    page: Number.isFinite(page) && page > 0 && page <= 500 ? page : 1,
  };
}

/** Query string for a set of filters, leaving out defaults so URLs stay short and shareable. */
export function sermonQueryString(query: SermonQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.series) params.set("series", query.series);
  if (query.speaker) params.set("speaker", query.speaker);
  if (query.language) params.set("language", query.language);
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function hasSermonFilters(query: SermonQuery): boolean {
  return Boolean(query.q || query.series || query.speaker || query.language);
}

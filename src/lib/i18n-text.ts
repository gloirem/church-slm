import type { Locale } from "@/i18n/config";

/** Shape of every bilingual `jsonb` column. French is the source language. */
export type I18nText = { fr?: string; en?: string };

export interface Localized {
  text: string;
  /** True when the requested language was missing and the other one is shown. */
  isFallback: boolean;
}

function read(value: unknown, locale: Locale): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const text = (value as Record<string, unknown>)[locale];
  return typeof text === "string" && text.trim() !== "" ? text : null;
}

/**
 * French typography for church-written text: a non-breaking space before
 * `: ; ? !` and inside « guillemets », so punctuation never starts a line.
 */
export function frenchSpacing(text: string): string {
  return text.replace(/(?<=\S) (?=[:;?!»](\s|$))/g, "\u00a0").replace(/« (?=\S)/g, "«\u00a0");
}

/** Text in the requested language, else in the other one, else `null`. */
export function localize(value: unknown, locale: Locale): Localized | null {
  const fr = read(value, "fr");
  const french = fr === null ? null : frenchSpacing(fr);
  const english = read(value, "en");
  const [own, other] = locale === "fr" ? [french, english] : [english, french];
  if (own !== null) return { text: own, isFallback: false };
  return other === null ? null : { text: other, isFallback: true };
}

/**
 * Reads several bilingual fields of one record and remembers whether any of
 * them fell back, so the page can show a single "not translated yet" line.
 */
export function createLocalizer(locale: Locale) {
  let translated = true;
  return {
    text(value: unknown): string | null {
      const result = localize(value, locale);
      if (result?.isFallback) translated = false;
      return result?.text ?? null;
    },
    get translated() {
      return translated;
    },
  };
}

/** Builds a bilingual value from form input, dropping empty languages; `null` when both are empty. */
export function toI18n(fr: string | undefined, en: string | undefined): I18nText | null {
  const value: I18nText = {};
  if (fr?.trim()) value.fr = fr.trim();
  if (en?.trim()) value.en = en.trim();
  return value.fr || value.en ? value : null;
}

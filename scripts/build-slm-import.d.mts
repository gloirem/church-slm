/** Types of scripts/build-slm-import.mjs, for the unit test that keeps the import and the app in step. */
type I18n = { fr?: string; en?: string };

export const CONTENT_FILE: string;
export const OUTPUT_FILE: string;
export const ORG_SLUG: string;
export function slugify(text: string): string;
export function buildImportData(content: unknown): {
  profile: Record<string, unknown>;
  schedules: { weekday: number; start_time: string; end_time: string; label: I18n; position: number }[];
  sections: { code: string; content: Record<string, unknown>; position: number }[];
  sermon: { slug: string; title: I18n; speaker_name: string; preached_on: string; language: string };
  event: { slug: string; title: I18n; description: I18n; starts_at: string; ends_at: string; is_all_day: boolean };
};
export function buildImportSql(content: unknown): string;

/** Types of scripts/slm-rows.mjs: the pilot church's content as database-shaped rows. */
type I18n = { fr?: string; en?: string };

export interface SlmImportData {
  media: { id: string; file: string; static_path: string; mime_type: string; width: number; height: number; bytes: number; alt: I18n }[];
  profile: Record<string, unknown> & { logo_media_id: string; hero_media_id: string };
  schedules: { weekday: number; start_time: string; end_time: string; label: I18n; position: number; is_main: boolean }[];
  sections: { code: string; content: Record<string, unknown>; position: number }[];
  series: { slug: string; title: I18n }[];
  sermons: {
    slug: string;
    series: string;
    title: I18n;
    speaker_name: string;
    preached_on: string | null;
    language: string;
    description: I18n;
    video_url: string | null;
    topics: string[];
    scripture_refs: string[];
    thumbnail: string | null;
  }[];
  superseded_sermons: string[];
  events: {
    slug: string;
    title: I18n;
    description: I18n;
    venue: string | null;
    starts_at: string;
    ends_at: string;
    is_all_day: boolean;
    image: string | null;
  }[];
  pages: { slug: string; title: I18n; excerpt: I18n; body: I18n; image: string | null }[];
}

export function slugify(text: string): string;
export function buildImportData(content: unknown, archive: unknown, media: unknown): SlmImportData;

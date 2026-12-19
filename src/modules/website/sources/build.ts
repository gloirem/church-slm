import type { I18nText } from "@/lib/i18n-text";
import type { ContentStatus } from "@/services/supabase/types";
import type { Json } from "@/services/supabase/types";
import type { Dataset, Row } from "./types";

/** Helpers that turn plain content into complete database-shaped rows. */

export const EMPTY_DATASET: Dataset = {
  profile: null,
  media: [],
  schedules: [],
  sections: [],
  branches: [],
  navigation: [],
  announcements: [],
  series: [],
  sermons: [],
  events: [],
  pages: [],
  inquiries: [],
  revisions: [],
};

/** Stable, UUID-shaped identifier for file-backed rows. */
export function fileId(group: number, index: number): string {
  return `00000000-0000-4000-8${String(group).padStart(3, "0")}-${String(index).padStart(12, "0")}`;
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/, "");
}

export function rowBuilder(organizationId: string, stampedAt: string) {
  const audit = { created_at: stampedAt, updated_at: stampedAt, created_by: null, updated_by: null };
  const base = { organization_id: organizationId, ...audit };
  const workflow = (status: ContentStatus, publishedAt: string | null = stampedAt) => ({
    status,
    published_at: status === "published" ? publishedAt : null,
    archived_at: status === "archived" ? stampedAt : null,
  });

  return {
    profile: (values: Partial<Row<"profile">>): Row<"profile"> => ({
      ...base,
      welcome_headline: null,
      welcome_message: null,
      pastor_name: null,
      pastor_title: null,
      pastor_message: null,
      address: null,
      address_i18n: null,
      landmark: null,
      pastor_name_i18n: null,
      phone: null,
      whatsapp: null,
      email: null,
      social: null,
      brand_primary: null,
      brand_accent: null,
      logo_media_id: null,
      hero_media_id: null,
      ...values,
    }),
    schedule: (
      id: string,
      weekday: number,
      start: string,
      label: I18nText | null,
      position: number,
      end: string | null = null,
      isMain = true,
    ): Row<"schedule"> => ({
      ...base,
      id,
      branch_id: null,
      weekday,
      start_time: `${start}:00`,
      end_time: end ? `${end}:00` : null,
      label,
      position,
      is_active: true,
      is_main: isMain,
    }),
    nav: (id: string, location: "header" | "footer", label: I18nText, href: string, position: number): Row<"nav"> => ({
      ...base,
      id,
      location,
      label,
      href,
      position,
      is_visible: true,
    }),
    series: (id: string, slug: string, title: I18nText, status: ContentStatus = "published"): Row<"series"> => ({
      ...base,
      ...workflow(status),
      id,
      slug,
      title,
      description: null,
    }),
    sermon: (
      values: Pick<Row<"sermon">, "id" | "slug" | "title"> & Partial<Row<"sermon">>,
      status: ContentStatus = "published",
    ): Row<"sermon"> => ({
      ...base,
      ...workflow(status),
      branch_id: null,
      series_id: null,
      speaker_name: null,
      preached_on: null,
      scripture_refs: [],
      description: null,
      language: "fr",
      video_url: null,
      audio_url: null,
      thumbnail_media_id: null,
      topics: [],
      ...values,
    }),
    event: (
      values: Pick<Row<"event">, "id" | "slug" | "title" | "starts_at"> & Partial<Row<"event">>,
      status: ContentStatus = "published",
    ): Row<"event"> => ({
      ...base,
      ...workflow(status),
      branch_id: null,
      description: null,
      venue: null,
      ends_at: null,
      is_all_day: false,
      image_media_id: null,
      is_public: true,
      capacity: null,
      registration_open: false,
      ...values,
    }),
    page: (
      values: Pick<Row<"page">, "id" | "slug" | "title"> & Partial<Row<"page">>,
      status: ContentStatus = "published",
    ): Row<"page"> => ({
      ...base,
      ...workflow(status),
      branch_id: null,
      page_type: "page",
      excerpt: null,
      body: null,
      seo_title: null,
      seo_description: null,
      og_image_media_id: null,
      noindex: false,
      publish_at: null,
      ...values,
    }),
    announcement: (
      values: Pick<Row<"announcement">, "id" | "title"> & Partial<Row<"announcement">>,
      status: ContentStatus = "published",
    ): Row<"announcement"> => ({
      ...base,
      ...workflow(status),
      branch_id: null,
      body: null,
      starts_at: null,
      ends_at: null,
      ...values,
    }),
    section: (id: string, code: string, content: object, position: number): Row<"section"> => ({
      ...base,
      id,
      code,
      content: content as Json,
      position,
      is_visible: true,
    }),
    inquiry: (values: Pick<Row<"inquiry">, "id" | "kind" | "name"> & Partial<Row<"inquiry">>): Row<"inquiry"> => ({
      ...base,
      branch_id: null,
      email: null,
      phone: null,
      message: null,
      preferred_locale: "fr",
      consent_given: true,
      status: "new",
      handled_by: null,
      ...values,
    }),
    media: (
      id: string,
      fileName: string,
      mimeType: string,
      bytes: number,
      alt: I18nText | null,
      /** Interim static file (`/churches/{slug}/…`) and its pixel size, while Storage is not live. */
      still: { path: string; width: number; height: number } | null = null,
    ): Row<"media"> => ({
      ...base,
      id,
      branch_id: null,
      storage_path: `${organizationId}/hq/${fileName}`,
      static_path: still?.path ?? null,
      mime_type: mimeType,
      alt,
      width: still?.width ?? null,
      height: still?.height ?? null,
      bytes,
      is_public: true,
      archived_at: null,
    }),
    revision: (
      id: string,
      table: Row<"revision">["entity_table"],
      entityId: string,
      action: string,
      from: ContentStatus,
      to: ContentStatus,
      at: string,
    ): Row<"revision"> => ({
      id,
      organization_id: organizationId,
      branch_id: null,
      entity_table: table,
      entity_id: entityId,
      action,
      from_status: from,
      to_status: to,
      actor_profile_id: null,
      snapshot: {},
      created_at: at,
      created_by: null,
    }),
  };
}

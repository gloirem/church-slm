import type { Tables, WorkflowTable } from "@/services/supabase/types";
import type { SermonQuery } from "../types";
import type { ContentSource, Counted, Dataset, Row, StaffSource } from "./types";

/** Lower case without accents, for forgiving search. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function page<T>(rows: T[], pageNumber: number, pageSize: number): Counted<T> {
  const start = (Math.max(pageNumber, 1) - 1) * pageSize;
  return { rows: rows.slice(start, start + pageSize), total: rows.length };
}

const byDateDesc = (a: string | null, b: string | null) => (b ?? "").localeCompare(a ?? "");

const TABLES = {
  website_pages: "pages",
  sermons: "sermons",
  sermon_series: "series",
  events: "events",
  announcements: "announcements",
} as const satisfies Record<WorkflowTable, keyof Dataset>;

export function matchesSermonQuery(
  sermon: Row<"sermon">,
  query: SermonQuery,
  seriesId: string | null | undefined,
): boolean {
  if (query.language && sermon.language !== query.language) return false;
  if (query.speaker && sermon.speaker_name !== query.speaker) return false;
  if (query.series && sermon.series_id !== seriesId) return false;
  if (!query.q) return true;
  const title = sermon.title as { fr?: string; en?: string };
  const haystack = fold([title.fr, title.en, sermon.speaker_name, ...sermon.topics].filter(Boolean).join(" "));
  return fold(query.q)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/**
 * In-memory content source. `now` is injected so the visibility rules
 * (published, `publish_at` reached, announcement window) can be tested.
 */
export function createMemorySource(data: Dataset, scope: "public" | "staff", now: () => Date): StaffSource {
  const visible = <T extends { status: string }>(rows: T[]) =>
    scope === "staff" ? rows.filter((row) => row.status !== "archived") : rows.filter((row) => row.status === "published");
  const due = (iso: string | null) => iso === null || new Date(iso) <= now();

  const source: ContentSource = {
    profile: async () => data.profile,
    media: async (ids) => data.media.filter((asset) => ids.includes(asset.id) && !asset.archived_at),
    serviceSchedules: async () =>
      data.schedules
        .filter((slot) => scope === "staff" || slot.is_active)
        .sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time) || a.position - b.position),
    sections: async () =>
      data.sections
        .filter((section) => scope === "staff" || section.is_visible)
        .sort((a, b) => a.position - b.position || a.code.localeCompare(b.code)),
    branches: async () => [...data.branches].sort((a, b) => Number(b.is_headquarters) - Number(a.is_headquarters)),
    navigation: async () =>
      data.navigation
        .filter((item) => scope === "staff" || item.is_visible)
        .sort((a, b) => a.location.localeCompare(b.location) || a.position - b.position),
    announcements: async () =>
      visible(data.announcements).filter(
        (item) => scope === "staff" || (due(item.starts_at) && (item.ends_at === null || new Date(item.ends_at) > now())),
      ),
    series: async () => visible(data.series),
    sermons: async (query, pageSize) => {
      const seriesId = query.series ? visible(data.series).find((item) => item.slug === query.series)?.id : null;
      const rows = visible(data.sermons)
        .filter((sermon) => matchesSermonQuery(sermon, query, seriesId))
        .sort((a, b) => byDateDesc(a.preached_on, b.preached_on));
      return page(rows, query.page, pageSize);
    },
    sermonBySlug: async (slug) => visible(data.sermons).find((sermon) => sermon.slug === slug) ?? null,
    speakers: async () =>
      [...new Set(visible(data.sermons).flatMap((sermon) => sermon.speaker_name ?? []))].sort((a, b) =>
        a.localeCompare(b),
      ),
    events: async () =>
      visible(data.events)
        .filter((event) => scope === "staff" || event.is_public)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    eventBySlug: async (slug) =>
      visible(data.events).find((event) => event.slug === slug && (scope === "staff" || event.is_public)) ?? null,
    pages: async (type, pageNumber, pageSize) =>
      page(
        visible(data.pages)
          .filter((item) => item.page_type === type && (scope === "staff" || due(item.publish_at)))
          .sort((a, b) => byDateDesc(a.published_at, b.published_at)),
        pageNumber,
        pageSize,
      ),
    pageBySlug: async (slug) =>
      visible(data.pages).find((item) => item.slug === slug && (scope === "staff" || due(item.publish_at))) ?? null,
  };

  return {
    ...source,
    list: async <T extends WorkflowTable>(table: T) =>
      ([...data[TABLES[table]]] as Tables<T>[]).sort((a, b) => byDateDesc(a.updated_at, b.updated_at)),
    byId: async <T extends WorkflowTable>(table: T, id: string) =>
      (data[TABLES[table]] as Tables<T>[]).find((row) => row.id === id) ?? null,
    revisions: async (table, id) =>
      data.revisions
        .filter((revision) => revision.entity_table === table && revision.entity_id === id)
        .sort((a, b) => byDateDesc(a.created_at, b.created_at)),
    inquiries: async () => [...data.inquiries].sort((a, b) => byDateDesc(a.created_at, b.created_at)),
    allMedia: async () => data.media.filter((asset) => !asset.archived_at),
  };
}

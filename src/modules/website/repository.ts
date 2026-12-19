import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Locale } from "@/i18n/config";
import { localize } from "@/lib/i18n-text";
import { DEMO_CHURCH_SLUG, PILOT_CHURCH_SLUG } from "@/lib/tenant/churches";
import { getSupabaseConfig } from "@/services/supabase/config";
import { createSupabasePublicClient } from "@/services/supabase/public";
import {
  mapAnnouncement,
  mapEvent,
  mapMedia,
  mapNavItem,
  mapPage,
  mapProfile,
  mapSermon,
  mapServiceSlot,
  type MediaLookup,
} from "./mappers";
import { nextService } from "./schedule";
import { EMPTY_DATASET, rowBuilder } from "./sources/build";
import { DEMO_DATASET, DEMO_EDITORIAL } from "./sources/demo";
import { createMemorySource } from "./sources/memory";
import { SLM_DATASET, SLM_EDITORIAL } from "./sources/slm";
import { createSupabaseSource } from "./sources/supabase";
import type { ContentSource, Dataset, Row } from "./sources/types";
import type {
  AnnouncementItem,
  Editorial,
  EventItem,
  NavItem,
  NextService,
  PageItem,
  Paged,
  PublicProfile,
  SermonFacets,
  SermonItem,
  SermonQuery,
  ServiceSlot,
} from "./types";

export const SERMON_PAGE_SIZE = 20;
export const ARTICLE_PAGE_SIZE = 20;

/** Cache tag of everything a church publishes; CMS writes expire it. */
export const siteTag = (churchSlug: string) => `site:${churchSlug}`;

/** Content is served from cache and refreshed in the background every five minutes. */
const CONTENT_LIFE = { stale: 300, revalidate: 300, expire: 86_400 };

const EMPTY_PROFILE = rowBuilder("", "").profile({});

/** Content served while no database is connected (and for homepage sections that have no table). */
export function fileDataset(churchSlug: string): Dataset {
  if (churchSlug === PILOT_CHURCH_SLUG) return SLM_DATASET;
  if (churchSlug === DEMO_CHURCH_SLUG) return DEMO_DATASET;
  return EMPTY_DATASET;
}

export function getEditorial(churchSlug: string): Editorial | null {
  if (churchSlug === PILOT_CHURCH_SLUG) return SLM_EDITORIAL;
  if (churchSlug === DEMO_CHURCH_SLUG) return DEMO_EDITORIAL;
  return null;
}

/** Visitor's view of a church's content: Supabase when configured, the content file otherwise. */
async function publicSource(churchSlug: string): Promise<ContentSource> {
  const client = createSupabasePublicClient();
  if (!client) return createMemorySource(fileDataset(churchSlug), "public", () => new Date());

  const { data, error } = await client.rpc("resolve_organization", { p_slug: churchSlug });
  if (error) throw new Error(`Supabase: ${error.message}`);
  const organization = data?.[0];
  // An organization the database does not know (or has suspended) publishes nothing.
  return organization
    ? createSupabaseSource(client, organization.id, "public")
    : createMemorySource(EMPTY_DATASET, "public", () => new Date());
}

async function mediaLookup(source: ContentSource, locale: Locale, ids: (string | null)[]): Promise<MediaLookup> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const assets = wanted.length > 0 ? await source.media(wanted) : [];
  const supabaseUrl = getSupabaseConfig()?.url;
  return (id) => {
    const asset = assets.find((candidate) => candidate.id === id);
    return asset ? mapMedia(asset, locale, supabaseUrl) : null;
  };
}

export async function getProfile(churchSlug: string, locale: Locale): Promise<PublicProfile> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const source = await publicSource(churchSlug);
  const row = (await source.profile()) ?? EMPTY_PROFILE;
  return mapProfile(row, locale, await mediaLookup(source, locale, [row.logo_media_id, row.hero_media_id]));
}

export async function getServiceSlots(churchSlug: string, locale: Locale): Promise<ServiceSlot[]> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const source = await publicSource(churchSlug);
  const [rows, endTimes] = await Promise.all([source.serviceSchedules(), source.serviceEndTimes()]);
  return rows.map((row) => mapServiceSlot(row, locale, endTimes[row.id] ?? null));
}

export async function getNextService(churchSlug: string, locale: Locale, timeZone: string): Promise<NextService | null> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  return nextService(await getServiceSlots(churchSlug, locale), new Date(), timeZone);
}

export async function getNavigation(
  churchSlug: string,
  locale: Locale,
): Promise<{ header: NavItem[]; footer: NavItem[] }> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const rows = await (await publicSource(churchSlug)).navigation();
  const items = (location: string) =>
    rows.filter((row) => row.location === location).flatMap((row) => mapNavItem(row, locale) ?? []);
  return { header: items("header"), footer: items("footer") };
}

export async function getAnnouncements(churchSlug: string, locale: Locale): Promise<AnnouncementItem[]> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const rows = await (await publicSource(churchSlug)).announcements();
  return rows.flatMap((row) => mapAnnouncement(row, locale) ?? []);
}

async function toSermons(source: ContentSource, rows: Row<"sermon">[], locale: Locale): Promise<SermonItem[]> {
  const [series, media] = await Promise.all([
    rows.some((row) => row.series_id) ? source.series() : [],
    mediaLookup(source, locale, rows.map((row) => row.thumbnail_media_id)),
  ]);
  return rows.map((row) => mapSermon(row, locale, series.find((item) => item.id === row.series_id) ?? null, media));
}

export async function listSermons(churchSlug: string, locale: Locale, query: SermonQuery): Promise<Paged<SermonItem>> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const source = await publicSource(churchSlug);
  const { rows, total } = await source.sermons(query, SERMON_PAGE_SIZE);
  return {
    items: await toSermons(source, rows, locale),
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / SERMON_PAGE_SIZE)),
  };
}

export async function getSermonFacets(churchSlug: string, locale: Locale): Promise<SermonFacets> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const source = await publicSource(churchSlug);
  const [series, speakers] = await Promise.all([source.series(), source.speakers()]);
  return {
    series: series.flatMap((row) => {
      const title = localize(row.title, locale)?.text;
      return title ? { slug: row.slug, title } : [];
    }),
    speakers,
  };
}

export async function getSermon(churchSlug: string, locale: Locale, sermonSlug: string): Promise<SermonItem | null> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const source = await publicSource(churchSlug);
  const row = await source.sermonBySlug(sermonSlug);
  return row ? (await toSermons(source, [row], locale))[0] : null;
}

export interface EventGroups {
  /** Started and not yet finished. */
  current: EventItem[];
  upcoming: EventItem[];
  /** Most recent first. */
  past: EventItem[];
}

export async function getEvents(churchSlug: string, locale: Locale): Promise<EventGroups> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const now = Date.now();
  const events = (await (await publicSource(churchSlug)).events()).map((row) => mapEvent(row, locale));
  const start = (event: EventItem) => new Date(event.startsAt).getTime();
  // An event without an end is over at the end of the day it started.
  const end = (event: EventItem) => (event.endsAt ? new Date(event.endsAt).getTime() : start(event) + 12 * 3_600_000);
  return {
    current: events.filter((event) => start(event) <= now && end(event) > now),
    upcoming: events.filter((event) => start(event) > now),
    past: events.filter((event) => end(event) <= now).reverse(),
  };
}

export async function getEvent(churchSlug: string, locale: Locale, eventSlug: string): Promise<EventItem | null> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const row = await (await publicSource(churchSlug)).eventBySlug(eventSlug);
  return row ? mapEvent(row, locale) : null;
}

export async function listArticles(churchSlug: string, locale: Locale, page: number): Promise<Paged<PageItem>> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const { rows, total } = await (await publicSource(churchSlug)).pages("article", page, ARTICLE_PAGE_SIZE);
  return {
    items: rows.map((row) => mapPage(row, locale)),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / ARTICLE_PAGE_SIZE)),
  };
}

/** A published page or article by slug, or `null`. */
export async function getPage(churchSlug: string, locale: Locale, pageSlug: string): Promise<PageItem | null> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const row = await (await publicSource(churchSlug)).pageBySlug(pageSlug);
  return row ? mapPage(row, locale) : null;
}

export interface SiteIndex {
  sermons: { slug: string; updatedAt: string }[];
  events: { slug: string; updatedAt: string }[];
  pages: { slug: string; type: "page" | "article"; updatedAt: string; noindex: boolean }[];
}

/** Slugs of everything published, for the sitemap and for prerendering. */
export async function getSiteIndex(churchSlug: string): Promise<SiteIndex> {
  "use cache";
  cacheTag(siteTag(churchSlug));
  cacheLife(CONTENT_LIFE);

  const source = await publicSource(churchSlug);
  const all = { q: "", series: "", speaker: "", language: "" as const, page: 1 };
  const [sermons, events, pages, articles] = await Promise.all([
    source.sermons(all, 1000),
    source.events(),
    source.pages("page", 1, 500),
    source.pages("article", 1, 500),
  ]);
  return {
    sermons: sermons.rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at })),
    events: events.map((row) => ({ slug: row.slug, updatedAt: row.updated_at })),
    pages: [...pages.rows, ...articles.rows].map((row) => ({
      slug: row.slug,
      type: row.page_type === "article" ? "article" : "page",
      updatedAt: row.updated_at,
      noindex: row.noindex,
    })),
  };
}

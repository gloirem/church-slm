import type { Locale } from "@/i18n/config";
import { createLocalizer } from "@/lib/i18n-text";
import type { Tables } from "@/services/supabase/types";
import type { Row } from "./sources/types";
import type {
  AnnouncementItem,
  BranchItem,
  EventItem,
  MediaImage,
  NavItem,
  PageItem,
  PublicProfile,
  SermonItem,
  SermonLanguage,
  ServiceSlot,
  SocialLinks,
} from "./types";

export const PUBLIC_MEDIA_BUCKET = "public-media";

export type MediaLookup = (id: string | null) => MediaImage | null;

/** Public URL of a file in the public bucket; `null` without a storage base URL. */
export function mediaUrl(storagePath: string, supabaseUrl: string | null | undefined): string | null {
  if (!supabaseUrl) return null;
  const path = storagePath.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/${path}`;
}

/** Same shape as the database check: a site path below `/churches/`, nothing else. */
const STATIC_PATH = /^\/churches\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+([_-][a-z0-9]+)*)+\.(webp|avif|jpg|jpeg|png|pdf)$/;

export function staticMediaPath(path: string | null | undefined): string | null {
  return path && path.length <= 300 && STATIC_PATH.test(path) ? path : null;
}

export function mapMedia(
  row: Tables<"media_assets">,
  locale: Locale,
  supabaseUrl: string | null | undefined,
): MediaImage | null {
  // Interim: a file deployed with the site (public/churches/{slug}/…) wins over Storage, which is not live yet.
  const src = staticMediaPath(row.static_path) ?? mediaUrl(row.storage_path, supabaseUrl);
  if (!src || !row.mime_type.startsWith("image/")) return null;
  return { src, alt: createLocalizer(locale).text(row.alt) ?? "", width: row.width, height: row.height };
}

const SOCIAL_KEYS: Record<string, keyof SocialLinks> = {
  facebook: "facebook",
  youtube: "youtube",
  instagram: "instagram",
  whatsapp_channel: "whatsappChannel",
  maps: "maps",
};

function mapSocial(value: unknown): SocialLinks {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const links: SocialLinks = {};
  for (const [key, link] of Object.entries(value)) {
    const name = SOCIAL_KEYS[key];
    if (name && typeof link === "string" && link.startsWith("https://")) links[name] = link;
  }
  return links;
}

/** Accepts a stored `https://wa.me/…` link or a phone number. */
export function whatsappLink(value: string | null): string | null {
  if (!value?.trim()) return null;
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(value.trim())) return value.trim();
  const digits = value.replace(/\D/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

const blank = (value: string | null) => (value?.trim() ? value.trim() : null);

export function mapProfile(
  row: Tables<"organization_public_profiles">,
  locale: Locale,
  media: MediaLookup,
): PublicProfile {
  const t = createLocalizer(locale);
  return {
    welcomeHeadline: t.text(row.welcome_headline),
    welcomeMessage: t.text(row.welcome_message),
    pastorName: t.text(row.pastor_name_i18n) ?? blank(row.pastor_name),
    pastorTitle: t.text(row.pastor_title),
    pastorMessage: t.text(row.pastor_message),
    address: t.text(row.address_i18n) ?? blank(row.address),
    landmark: t.text(row.landmark),
    phone: blank(row.phone),
    whatsappUrl: whatsappLink(row.whatsapp),
    email: blank(row.email),
    social: mapSocial(row.social),
    brand: {
      ...(row.brand_primary ? { primary: row.brand_primary } : {}),
      ...(row.brand_accent ? { accent: row.brand_accent } : {}),
    },
    logo: media(row.logo_media_id),
    hero: media(row.hero_media_id),
  };
}

export function mapServiceSlot(row: Tables<"service_schedules">, locale: Locale): ServiceSlot {
  return {
    id: row.id,
    weekday: row.weekday,
    time: row.start_time.slice(0, 5),
    endTime: row.end_time ? row.end_time.slice(0, 5) : null,
    label: createLocalizer(locale).text(row.label),
    isMain: row.is_main,
  };
}

export function mapSermon(
  row: Tables<"sermons">,
  locale: Locale,
  series: Tables<"sermon_series"> | null,
  media: MediaLookup,
): SermonItem {
  const t = createLocalizer(locale);
  const seriesTitle = series ? t.text(series.title) : null;
  return {
    id: row.id,
    slug: row.slug,
    title: t.text(row.title) ?? row.slug,
    speaker: blank(row.speaker_name),
    preachedOn: row.preached_on,
    scriptureRefs: row.scripture_refs,
    description: t.text(row.description),
    language: row.language as SermonLanguage,
    videoUrl: row.video_url,
    audioUrl: row.audio_url,
    thumbnail: media(row.thumbnail_media_id),
    topics: row.topics,
    series: series && seriesTitle ? { slug: series.slug, title: seriesTitle } : null,
    updatedAt: row.updated_at,
    translated: t.translated,
  };
}

export function mapEvent(row: Tables<"events">, locale: Locale, media: MediaLookup = () => null): EventItem {
  const t = createLocalizer(locale);
  return {
    id: row.id,
    slug: row.slug,
    title: t.text(row.title) ?? row.slug,
    description: t.text(row.description),
    venue: blank(row.venue),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    allDay: row.is_all_day,
    image: media(row.image_media_id),
    registrationOpen: row.registration_open,
    updatedAt: row.updated_at,
    translated: t.translated,
  };
}

export function mapPage(row: Tables<"website_pages">, locale: Locale, media: MediaLookup = () => null): PageItem {
  const t = createLocalizer(locale);
  return {
    id: row.id,
    slug: row.slug,
    type: row.page_type === "article" ? "article" : "page",
    title: t.text(row.title) ?? row.slug,
    excerpt: t.text(row.excerpt),
    body: t.text(row.body),
    seoTitle: t.text(row.seo_title),
    seoDescription: t.text(row.seo_description),
    image: media(row.og_image_media_id),
    noindex: row.noindex,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    translated: t.translated,
  };
}

export function mapNavItem(row: Tables<"website_navigation">, locale: Locale): NavItem | null {
  const label = createLocalizer(locale).text(row.label);
  return label ? { id: row.id, href: row.href, label } : null;
}

export function mapAnnouncement(row: Tables<"announcements">, locale: Locale): AnnouncementItem | null {
  const t = createLocalizer(locale);
  const title = t.text(row.title);
  return title ? { id: row.id, title, body: t.text(row.body) } : null;
}

export function mapBranch(row: Row<"branch">): BranchItem {
  return { id: row.id, name: row.name, isHeadquarters: row.is_headquarters, address: blank(row.address) };
}

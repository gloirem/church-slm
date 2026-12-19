import type { Locale } from "@/i18n/config";
import { DEFAULT_PUBLIC_THEME, type PublicTheme } from "@/lib/tenant/types";
import { getImages, getProfile, getSections } from "./repository";
import type { MediaImage } from "./types";

export async function getPublicTheme(churchSlug: string): Promise<PublicTheme> {
  return (await getSections(churchSlug)).appearance?.theme ?? DEFAULT_PUBLIC_THEME;
}

/**
 * The photograph behind a page's header: the one the church chose for that
 * route, else its homepage photo, else none (the header draws a gradient).
 */
export async function getHeaderImage(churchSlug: string, locale: Locale, route: string | null): Promise<MediaImage | null> {
  const [{ appearance }, profile] = await Promise.all([getSections(churchSlug), getProfile(churchSlug, locale)]);
  const id = route ? appearance?.headers[route] : null;
  if (!id) return profile.hero;
  return (await getImages(churchSlug, locale, [id]))[id] ?? profile.hero;
}

/** Photographs that lead the homepage sections, by the name the church filed them under. */
export async function getSectionPhotos(churchSlug: string, locale: Locale): Promise<Record<string, MediaImage | null>> {
  const { appearance } = await getSections(churchSlug);
  const photos = appearance?.photos ?? {};
  const images = await getImages(churchSlug, locale, Object.values(photos));
  return Object.fromEntries(Object.entries(photos).map(([name, id]) => [name, images[id] ?? null]));
}

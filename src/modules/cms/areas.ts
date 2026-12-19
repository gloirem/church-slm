import type { IconName } from "@/components/ui/icon";

/** Content types that move through the publishing workflow; also their route segment. */
export const COLLECTION_KEYS = ["pages", "sermons", "series", "events", "announcements"] as const;
export type CollectionKey = (typeof COLLECTION_KEYS)[number];

export function isCollectionKey(value: string): value is CollectionKey {
  return (COLLECTION_KEYS as readonly string[]).includes(value);
}

/** Areas of the website manager, in menu order. `key` is a message under `cms.areas`. */
export const WEBSITE_AREAS = [
  { key: "overview", segment: "", icon: "globe" },
  { key: "pages", segment: "pages", icon: "file" },
  { key: "sermons", segment: "sermons", icon: "audio" },
  { key: "series", segment: "series", icon: "list" },
  { key: "events", segment: "events", icon: "calendar" },
  { key: "announcements", segment: "announcements", icon: "megaphone" },
  { key: "sections", segment: "sections", icon: "home" },
  { key: "serviceTimes", segment: "service-times", icon: "clock" },
  { key: "navigation", segment: "navigation", icon: "menu" },
  { key: "profile", segment: "profile", icon: "palette" },
  { key: "inquiries", segment: "inquiries", icon: "inbox" },
  { key: "media", segment: "media", icon: "image" },
] as const satisfies readonly { key: string; segment: string; icon: IconName }[];

export type WebsiteAreaKey = (typeof WEBSITE_AREAS)[number]["key"];

export function websiteHref(segment: string): string {
  return segment ? `/app/website/${segment}` : "/app/website";
}

/** Whether a path below `/app/website` is a screen of the website manager. */
export function isWebsiteRoute(parts: string[]): boolean {
  const [area = "", id, ...extra] = parts;
  if (extra.length > 0) return false;
  if (isCollectionKey(area)) return true;
  return id === undefined && WEBSITE_AREAS.some((item) => item.segment === area);
}

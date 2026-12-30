/** Built-in navigation, used until a church defines its own in the CMS. Keys are `nav.*` messages. */
export const DEFAULT_HEADER_NAV = ["about", "ministries", "sermons", "events", "contact"] as const;

export const DEFAULT_FOOTER_NAV = [
  "about",
  "leadership",
  "ministries",
  "branches",
  "sermons",
  "live",
  "events",
  "news",
  "gallery",
  "visit",
  "contact",
] as const;

export const LEGAL_NAV = ["privacy", "terms"] as const;

export type NavKey = (typeof DEFAULT_FOOTER_NAV)[number] | (typeof LEGAL_NAV)[number];

export function navPath(key: NavKey): string {
  return `/${key}`;
}

/** Public sections announced but not built yet: each shows an honest "coming soon" page. */
export const COMING_SOON = {
  giving: "giving",
  prayer: "prayer",
  "bible-reading": "bibleReading",
} as const;

export type ComingSoonSlug = keyof typeof COMING_SOON;

/** Slugs a CMS page may not take over: they are routes of the application. */
export const RESERVED_SLUGS = [
  "adhesion",
  "about",
  "leadership",
  "branches",
  "ministries",
  "sermons",
  "live",
  "events",
  "news",
  "gallery",
  "visit",
  "contact",
  "sign-in",
  "membre",
  "compte",
  "forgot-password",
  "reset-password",
  "invitation",
  "unsubscribe",
  "tickets",
  "academy",
  "auth",
  "me",
  "app",
  "start",
  ...Object.keys(COMING_SOON),
] as const;

/** True for links that leave the site or open another app. */
export function isExternalHref(href: string): boolean {
  return !href.startsWith("/");
}

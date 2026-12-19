import type { I18nText } from "@/lib/i18n-text";
import type { ChurchBrand } from "@/lib/tenant/types";

export interface MediaImage {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
}

/** Public links of a church, keyed by network. Only `https://` values are kept. */
export type SocialLinks = Partial<Record<"facebook" | "youtube" | "instagram" | "whatsappChannel", string>>;

export interface PublicProfile {
  welcomeHeadline: string | null;
  welcomeMessage: string | null;
  pastorName: string | null;
  pastorTitle: string | null;
  pastorMessage: string | null;
  address: string | null;
  phone: string | null;
  /** `https://wa.me/…` link built from the stored number or link. */
  whatsappUrl: string | null;
  email: string | null;
  social: SocialLinks;
  brand: ChurchBrand;
  logo: MediaImage | null;
  hero: MediaImage | null;
}

export interface ServiceSlot {
  id: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** Local time in the church's time zone, "HH:MM". */
  time: string;
  /** Known for file-backed content only: the database stores no end time. */
  endTime: string | null;
  label: string | null;
}

export interface NextService {
  /** ISO date (YYYY-MM-DD) in the church's time zone. */
  date: string;
  isToday: boolean;
  slots: ServiceSlot[];
}

export type SermonLanguage = "fr" | "en" | "other";

export interface SermonItem {
  id: string;
  slug: string;
  title: string;
  speaker: string | null;
  /** ISO date. */
  preachedOn: string | null;
  scriptureRefs: string[];
  /** Markdown. */
  description: string | null;
  language: SermonLanguage;
  videoUrl: string | null;
  audioUrl: string | null;
  thumbnail: MediaImage | null;
  topics: string[];
  series: { slug: string; title: string } | null;
  updatedAt: string;
  /** False when a field is shown in the other language. */
  translated: boolean;
}

export interface SermonQuery {
  q: string;
  series: string;
  speaker: string;
  language: SermonLanguage | "";
  page: number;
}

export interface SermonFacets {
  series: { slug: string; title: string }[];
  speakers: string[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

export interface EventItem {
  id: string;
  slug: string;
  title: string;
  /** Markdown. */
  description: string | null;
  venue: string | null;
  startsAt: string;
  endsAt: string | null;
  registrationOpen: boolean;
  updatedAt: string;
  translated: boolean;
}

export interface PageItem {
  id: string;
  slug: string;
  type: "page" | "article";
  title: string;
  excerpt: string | null;
  /** Markdown. */
  body: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  publishedAt: string | null;
  updatedAt: string;
  translated: boolean;
}

export interface NavItem {
  id: string;
  href: string;
  label: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  /** Markdown. */
  body: string | null;
}

interface Titled {
  eyebrow: I18nText;
  headline: I18nText;
}

/**
 * Homepage sections that have no table in the Phase 2 contract (vision,
 * mission, departments, magazine…). They are read from the church's content
 * file whether or not a database is connected.
 */
export interface Editorial {
  organization: { tagline: I18nText; footer_verse: I18nText };
  hero: { eyebrow: I18nText; actions: I18nText[] };
  pastors: { names: I18nText; title: I18nText; church_description: I18nText };
  vision: Titled & { text: I18nText };
  mission: Titled & {
    intro: I18nText;
    pillars: { title: I18nText; text: I18nText }[];
    values: { fr: string[]; en: string[] };
  };
  location: { address: I18nText; landmark: I18nText };
  departments: { headline: I18nText; intro: I18nText; items: { name: I18nText; text: I18nText }[] };
  magazine: {
    name: string;
    description: I18nText;
    /** `date` is "YYYY-MM". */
    issues: { number: number; date: string; title: I18nText }[];
  };
  closing_call: Titled;
}

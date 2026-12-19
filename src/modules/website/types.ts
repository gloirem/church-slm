import type { ChurchBrand } from "@/lib/tenant/types";

export interface MediaImage {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
}

/** Public links of a church, keyed by network. Only `https://` values are kept. */
export type SocialLinks = Partial<Record<"facebook" | "youtube" | "instagram" | "whatsappChannel" | "maps", string>>;

export interface PublicProfile {
  welcomeHeadline: string | null;
  welcomeMessage: string | null;
  pastorName: string | null;
  pastorTitle: string | null;
  pastorMessage: string | null;
  /** In the visitor's language when the church gave both. */
  address: string | null;
  /** How to find the place ("behind the …"). */
  landmark: string | null;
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
  /** Local time "HH:MM"; `null` when the church gave no end. */
  endTime: string | null;
  label: string | null;
  /** False for the other weekly gatherings (prayer, teaching, youth…): not announced as the "next service". */
  isMain: boolean;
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
  /** The church gave days, not hours: times are not shown. */
  allDay: boolean;
  /** Poster or photo. */
  image: MediaImage | null;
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
  /** Lead image (the page's sharing image). */
  image: MediaImage | null;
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

/** A place of worship as visitors may see it (`public_branches`). */
export interface BranchItem {
  id: string;
  name: string;
  isHeadquarters: boolean;
  address: string | null;
}

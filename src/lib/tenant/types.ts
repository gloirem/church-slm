import type { Locale } from "@/i18n/config";

export const MODULE_KEYS = [
  "members",
  "visitors",
  "attendance",
  "bibleReading",
  "website",
  "finance",
  "ministries",
  "reports",
  "academy",
  "pastoralCare",
  "messaging",
  "networkFinance",
  "networkDashboard",
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export type PackageId = "entry" | "essential" | "growth" | "network";

export type LocalizedText = Record<Locale, string>;

export interface ServiceTime {
  id: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** Local time in the church's time zone, "HH:MM". */
  time: string;
  branch: string | null;
}

export interface PastorWord {
  name: string;
  title: LocalizedText;
  intro: LocalizedText;
}

export interface EventSummary {
  id: string;
  title: LocalizedText;
  /** ISO 8601 instant. */
  startsAt: string;
}

export type SermonFormat = "audio" | "video" | "text";

export interface SermonSummary {
  id: string;
  title: LocalizedText;
  speaker: string;
  formats: SermonFormat[];
}

export interface ChurchContact {
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
}

/**
 * Public content that will come from the CMS. `null` or an empty list means
 * "not yet published": the UI hides the section or shows a neutral line.
 */
export interface ChurchContent {
  welcomeMessage: LocalizedText | null;
  liveUrl: string | null;
  serviceTimes: ServiceTime[];
  pastorWord: PastorWord | null;
  events: EventSummary[];
  sermons: SermonSummary[];
  readingCampaign: { name: LocalizedText } | null;
  branches: string[];
  contact: ChurchContact;
}

export interface ChurchBrand {
  /** Hex colours. Omitted slots fall back to the platform default brand. */
  primary?: string;
  accent?: string;
}

export interface Church {
  slug: string;
  name: string;
  shortName: string;
  location: LocalizedText | null;
  defaultLocale: Locale;
  /** IANA time zone used for every date and time shown for this church. */
  timeZone: string;
  packageId: PackageId;
  /** Custom domains attached to this church, without scheme or port. */
  domains: string[];
  brand: ChurchBrand;
  /** Logo URL; `null` renders the monogram placeholder. */
  logoSrc: string | null;
  content: ChurchContent;
}

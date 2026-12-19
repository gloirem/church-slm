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

export interface ChurchBrand {
  /** Hex colours. Omitted slots fall back to the platform default brand. */
  primary?: string;
  accent?: string;
}

/**
 * Tenant record: what the platform must know before any content is read.
 * Everything a visitor sees comes from the website repository
 * (`src/modules/website/repository.ts`), not from here.
 */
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
  /** Default brand; the church's public profile overrides it once published. */
  brand: ChurchBrand;
}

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
  "planning",
  "academy",
  "pastoralCare",
  "messaging",
  "networkFinance",
  "networkDashboard",
  "hr",
  "events",
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export type PackageId = "entry" | "essential" | "growth" | "network";

export type LocalizedText = Record<Locale, string>;

/**
 * Look of a church's public website. "cinematic": dark, photo-led (the default).
 * "paper": the same layouts on light surfaces. The staff area is not themed.
 */
export const PUBLIC_THEMES = ["cinematic", "paper"] as const;
export type PublicTheme = (typeof PUBLIC_THEMES)[number];
export const DEFAULT_PUBLIC_THEME: PublicTheme = "cinematic";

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
/** Photos of the church in its PDF reports (JPEG): the first page in colour, the others in its own tint. */
export interface ReportPictures {
  cover: string;
  /** Tall, beside the contents. */
  contents: string;
  /** Square, at the foot of the summary's column. */
  column: string;
  /** Wide, their subject at the right, under a verse where a page ends early. */
  panels: string[];
  /** Tall, on the last page. */
  last: string;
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
  /** Modules this church has beyond its package (kept in step with the modules enabled for it in the database). */
  extraModules?: readonly ModuleKey[];
  /** Custom domains attached to this church, without scheme or port. */
  domains: string[];
  /** Default brand; the church's public profile overrides it once published. */
  brand: ChurchBrand;
  /** Look of the staff and finance screens: a named palette, the church's own logo, and the pictures (JPEG, 16:9) on the first page of its PowerPoint reports. Omitted: the platform's green. */
  staff?: { theme: "navy"; logo?: string; reports?: { finance: string; activities: string }; brochure?: Record<"finance" | "activities", ReportPictures> };
  /**
   * Fonts the church holds the right to use on its own printed sheets and
   * certificates (titles, signatures). Never used in menus or forms.
   */
  printFonts?: { title?: string; signature?: string };
  /** Letterhead of the church's printed sheets (as in its earlier tool): the line under the name, the address, the city of "Fait à …". */
  letterhead?: { line: string; address: string; city: string; stripBranchPrefix?: string };
  /** Front and back of the membership card, where the church has its own design. */
  memberCard?: {
    title: string;
    subtitle: string;
    dark: string;
    accent: string;
    contact: string[];
    signatory: { fr: string; en: string };
    verse?: { fr: { text: string; reference: string }; en: { text: string; reference: string } };
  };
  /** Where most members live: chosen beforehand on an empty member form. */
  usualPlace?: { province: string; ville: string };
  /** Address of the online membership form, added to `externalSite`. */
  joinForm?: string;
  /** When the pastors receive, and who: the times a member may choose. Omitted: any day and time. */
  receiving?: { weekday: number; from: string; to: string; stepMinutes: number; pastors: string[] };
  /**
   * The church's own public website, when it is not this platform's. Its public
   * pages here then send visitors there; the address root opens the sign-in;
   * sign-in, member space, workspace, tickets and forms stay here.
   */
  externalSite?: string;
  /** Technical help: shown at sign-in and in the "Aide" panel. */
  supportEmail?: string;
  /** The church's Bible reader on its own website: it recognises members and sends the days read to the plan marked `reader_app`. */
  bibleApp?: string;
  /**
   * Pictures of the student space (look "Portrait", owner's choice of 23 Dec
   * 2026): the welcome portrait, and by course code a cover and one picture per
   * module, in the order of the modules. Without them the space stays plain.
   */
  academyArt?: { portrait?: string; courses: Record<string, { cover: string; modules?: (string | null)[] }> };
  /**
   * Installable app (phones' home screen): the folder holding icon-192.png,
   * icon-512.png, maskable-512.png and apple-touch-icon.png, and the colour of
   * the bar. Without it the platform's own icon is used.
   */
  app?: { icons: string; themeColor: string };
}

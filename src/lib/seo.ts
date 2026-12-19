import type { Metadata } from "next";
import { LOCALES, type Locale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import type { Church } from "@/lib/tenant/types";

type SiteChurch = Pick<Church, "slug" | "domains" | "defaultLocale">;

export interface SiteEnv {
  rootDomain?: string;
  /** Full origin for deployments on an address the platform does not own (e.g. *.netlify.app). */
  siteUrl?: string;
}

/** Public origin of a church's site, without a trailing slash. */
export function siteOrigin(
  church: SiteChurch,
  env: SiteEnv = { rootDomain: process.env.PLATFORM_ROOT_DOMAIN, siteUrl: process.env.PUBLIC_SITE_URL },
): string {
  if (church.domains[0]) return `https://${church.domains[0]}`;
  if (env.rootDomain) return `https://${church.slug}.${env.rootDomain}`;
  return env.siteUrl?.replace(/\/+$/, "") || "http://localhost:3000";
}

export function absoluteUrl(origin: string, locale: Locale, path: string): string {
  return `${origin}${localizePath(locale, path)}`;
}

/** hreflang map for a path that exists in both languages. */
export function languageAlternates(origin: string, path: string, defaultLocale: Locale): Record<string, string> {
  return {
    ...Object.fromEntries(LOCALES.map((locale) => [locale, absoluteUrl(origin, locale, path)])),
    "x-default": absoluteUrl(origin, defaultLocale, path),
  };
}

const OG_LOCALE: Record<Locale, string> = { fr: "fr_FR", en: "en_GB" };

export interface PageSeo {
  church: SiteChurch & Pick<Church, "name">;
  locale: Locale;
  /** Application path without locale, e.g. "/sermons/slug". */
  path: string;
  /** Page title; omitted on the homepage, which uses the church name. */
  title?: string;
  description?: string | null;
  noindex?: boolean;
  /** Absolute URL of a share image, when one exists. */
  image?: string | null;
  type?: "website" | "article";
  publishedTime?: string | null;
}

/** Title, description, canonical, hreflang, Open Graph and Twitter tags for one page. */
export function buildMetadata(seo: PageSeo): Metadata {
  const origin = siteOrigin(seo.church);
  const url = absoluteUrl(origin, seo.locale, seo.path);
  const description = seo.description?.trim() || undefined;
  const socialTitle = seo.title ?? seo.church.name;
  const images = seo.image ? [seo.image] : undefined;

  return {
    title: seo.title,
    description,
    alternates: { canonical: url, languages: languageAlternates(origin, seo.path, seo.church.defaultLocale) },
    robots: seo.noindex ? { index: false, follow: false } : undefined,
    openGraph: {
      title: socialTitle,
      description,
      url,
      siteName: seo.church.name,
      locale: OG_LOCALE[seo.locale],
      alternateLocale: LOCALES.filter((locale) => locale !== seo.locale).map((locale) => OG_LOCALE[locale]),
      type: seo.type ?? "website",
      images,
      ...(seo.type === "article" && seo.publishedTime ? { publishedTime: seo.publishedTime } : {}),
    },
    twitter: { card: images ? "summary_large_image" : "summary", title: socialTitle, description, images },
  };
}

type JsonLd = Record<string, unknown>;

/** Drops empty values so structured data never states what is not known. */
function compact(value: JsonLd): JsonLd {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== null && item !== undefined && item !== "" && !(Array.isArray(item) && item.length === 0),
    ),
  );
}

export function churchJsonLd(input: {
  name: string;
  url: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logo?: string | null;
  sameAs?: string[];
}): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": ["Church", "Organization"],
    name: input.name,
    url: input.url,
    logo: input.logo,
    telephone: input.phone,
    email: input.email,
    address: input.address ? { "@type": "PostalAddress", streetAddress: input.address } : null,
    sameAs: input.sameAs?.filter((link) => link.startsWith("https://")),
  });
}

export function eventJsonLd(input: {
  name: string;
  url: string;
  startsAt: string;
  endsAt?: string | null;
  description?: string | null;
  venue?: string | null;
  organizer: string;
}): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "Event",
    name: input.name,
    url: input.url,
    startDate: input.startsAt,
    endDate: input.endsAt,
    description: input.description,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: input.venue ? { "@type": "Place", name: input.venue } : null,
    organizer: { "@type": "Organization", name: input.organizer },
  });
}

export function articleJsonLd(input: {
  headline: string;
  url: string;
  publishedAt?: string | null;
  modifiedAt?: string | null;
  description?: string | null;
  image?: string | null;
  publisher: string;
}): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline,
    mainEntityOfPage: input.url,
    datePublished: input.publishedAt,
    dateModified: input.modifiedAt ?? input.publishedAt,
    description: input.description,
    image: input.image,
    publisher: { "@type": "Organization", name: input.publisher },
  });
}

/** `null` unless the three properties search engines require are known. */
export function videoJsonLd(input: {
  name: string;
  url: string;
  videoUrl?: string | null;
  uploadDate?: string | null;
  thumbnailUrl?: string | null;
  description?: string | null;
}): JsonLd | null {
  if (!input.videoUrl || !input.uploadDate || !input.thumbnailUrl) return null;
  return compact({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: input.name,
    description: input.description ?? input.name,
    uploadDate: input.uploadDate,
    thumbnailUrl: input.thumbnailUrl,
    contentUrl: input.videoUrl,
    url: input.url,
  });
}

/** Safe `<script type="application/ld+json">` payload. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export interface SitemapPage {
  /** Application path without locale. */
  path: string;
  /** ISO date of the last change, when known. */
  lastModified?: string | null;
}

const xml = (text: string) =>
  text.replace(/[<>&'"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** One `<url>` per page and language, each listing its language alternates. */
export function renderSitemap(origin: string, pages: SitemapPage[], defaultLocale: Locale): string {
  const urls = pages.flatMap((page) =>
    LOCALES.map((locale) => {
      const alternates = Object.entries(languageAlternates(origin, page.path, defaultLocale))
        .map(([lang, href]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${xml(href)}"/>`)
        .join("");
      const lastModified = page.lastModified ? `<lastmod>${xml(page.lastModified.slice(0, 10))}</lastmod>` : "";
      return `<url><loc>${xml(absoluteUrl(origin, locale, page.path))}</loc>${lastModified}${alternates}</url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}

/** Staff and sign-in pages are never crawled; a church without a public site is closed entirely. */
export function renderRobots(origin: string, siteEnabled: boolean): string {
  if (!siteEnabled) return "User-agent: *\nDisallow: /\n";
  const closed = LOCALES.flatMap((locale) => [`Disallow: /${locale}/app`, `Disallow: /${locale}/sign-in`]);
  return ["User-agent: *", "Allow: /", ...closed, "", `Sitemap: ${origin}/sitemap.xml`, ""].join("\n");
}

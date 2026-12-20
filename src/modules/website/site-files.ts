import { siteOrigin, type SitemapPage } from "@/lib/seo";
import { isModuleEnabled } from "@/lib/tenant/modules";
import type { Church } from "@/lib/tenant/types";
import { DEFAULT_FOOTER_NAV, navPath, RESERVED_SLUGS } from "./navigation";
import type { SiteIndex } from "./repository";

/**
 * Origin for sitemap and robots: the configured one, or the address the
 * request actually came to when nothing is configured (local and preview hosts).
 */
export function requestOrigin(church: Church, host: string | null): string {
  const configured = siteOrigin(church);
  if (!configured.startsWith("http://localhost") || !host) return configured;
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}

/** Every indexable page of a church: built-in routes, then published content. `noindex` pages are left out. */
export function sitemapPages(church: Pick<Church, "packageId" | "extraModules">, index: SiteIndex): SitemapPage[] {
  if (!isModuleEnabled(church, "website")) return [];
  const reserved = RESERVED_SLUGS as readonly string[];
  const overrides = new Map(index.pages.map((page) => [page.slug, page]));
  const builtIn = ["/", ...DEFAULT_FOOTER_NAV.map(navPath)]
    .filter((path) => !overrides.get(path.slice(1))?.noindex)
    .map((path) => ({ path, lastModified: overrides.get(path.slice(1))?.updatedAt }));

  return [
    ...builtIn,
    ...index.pages
      .filter((page) => !page.noindex && (page.type === "article" || !reserved.includes(page.slug)))
      .map((page) => ({
        path: page.type === "article" ? `/news/${page.slug}` : `/${page.slug}`,
        lastModified: page.updatedAt,
      })),
    ...index.sermons.map((sermon) => ({ path: `/sermons/${sermon.slug}`, lastModified: sermon.updatedAt })),
    ...index.events.map((event) => ({ path: `/events/${event.slug}`, lastModified: event.updatedAt })),
  ];
}

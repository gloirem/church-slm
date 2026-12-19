import type { Metadata } from "next";
import { buildMetadata } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getPage } from "./repository";

/**
 * Metadata of a built-in page. A published CMS page with the same slug may
 * override the title and description, or ask search engines to skip the page.
 */
export async function routeMetadata(path: string, fallback: { title: string; description?: string }): Promise<Metadata> {
  const [church, locale] = await Promise.all([getCurrentChurch(), getCurrentLocale()]);
  const page = await getPage(church.slug, locale, path.slice(1));
  return buildMetadata({
    church,
    locale,
    path,
    title: page?.seoTitle ?? fallback.title,
    description: page?.seoDescription ?? page?.excerpt ?? fallback.description,
    noindex: page?.noindex,
  });
}

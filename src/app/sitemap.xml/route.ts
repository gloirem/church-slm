import { headers } from "next/headers";
import { renderSitemap } from "@/lib/seo";
import { churchForHost } from "@/lib/tenant/host";
import { getSiteIndex } from "@/modules/website/repository";
import { requestOrigin, sitemapPages } from "@/modules/website/site-files";

/** One sitemap per church, chosen by the host the request came to. */
export async function GET() {
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  if (!church) return new Response("Not found\n", { status: 404 });

  // A church whose website is elsewhere lists nothing here.
  const pages = church.externalSite ? [] : sitemapPages(church, await getSiteIndex(church.slug));
  return new Response(renderSitemap(requestOrigin(church, host), pages, church.defaultLocale), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}

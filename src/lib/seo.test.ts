import { describe, expect, it } from "vitest";
import {
  articleJsonLd,
  buildMetadata,
  churchJsonLd,
  eventJsonLd,
  renderRobots,
  renderSitemap,
  serializeJsonLd,
  siteOrigin,
  videoJsonLd,
} from "./seo";

const church = { slug: "slm", name: "Salt and Light Ministries", domains: [], defaultLocale: "fr" as const };

describe("siteOrigin", () => {
  it("prefers the custom domain, then the platform subdomain, then the configured address", () => {
    expect(siteOrigin({ ...church, domains: ["slm.example"] }, { rootDomain: "platform.example" })).toBe("https://slm.example");
    expect(siteOrigin(church, { rootDomain: "platform.example" })).toBe("https://slm.platform.example");
    expect(siteOrigin(church, { siteUrl: "https://slm.netlify.app/" })).toBe("https://slm.netlify.app");
    expect(siteOrigin(church, {})).toBe("http://localhost:3000");
  });
});

describe("buildMetadata", () => {
  const metadata = buildMetadata({
    church,
    locale: "en",
    path: "/sermons/hope",
    title: "Hope",
    description: " A message. ",
    image: "https://cdn.example/a.jpg",
    type: "article",
    publishedTime: "2026-10-28",
  });

  it("sets a canonical URL and hreflang alternates for both languages", () => {
    expect(metadata.alternates?.canonical).toBe("http://localhost:3000/en/sermons/hope");
    expect(metadata.alternates?.languages).toEqual({
      fr: "http://localhost:3000/fr/sermons/hope",
      en: "http://localhost:3000/en/sermons/hope",
      "x-default": "http://localhost:3000/fr/sermons/hope",
    });
  });

  it("fills Open Graph and Twitter tags", () => {
    expect(metadata.openGraph).toMatchObject({
      title: "Hope",
      description: "A message.",
      siteName: "Salt and Light Ministries",
      locale: "en_GB",
      alternateLocale: ["fr_FR"],
      type: "article",
      publishedTime: "2026-10-28",
      images: ["https://cdn.example/a.jpg"],
    });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", title: "Hope" });
  });

  it("falls back to the church name, a plain card and no robots rule", () => {
    const home = buildMetadata({ church, locale: "fr", path: "/", description: null });
    expect(home.title).toBeUndefined();
    expect(home.description).toBeUndefined();
    expect(home.alternates?.canonical).toBe("http://localhost:3000/fr");
    expect(home.openGraph).toMatchObject({ title: church.name, type: "website" });
    expect(home.twitter).toMatchObject({ card: "summary" });
    expect(home.robots).toBeUndefined();
  });

  it("marks noindex pages", () => {
    expect(buildMetadata({ church, locale: "fr", path: "/x", noindex: true }).robots).toEqual({ index: false, follow: false });
  });
});

describe("structured data", () => {
  it("describes the church with only what is known", () => {
    const data = churchJsonLd({ name: "SLM", url: "https://slm.example/fr", phone: "+243 1", email: null, sameAs: ["https://facebook.com/x", "ftp://no"] });
    expect(data).toEqual({
      "@context": "https://schema.org",
      "@type": ["Church", "Organization"],
      name: "SLM",
      url: "https://slm.example/fr",
      telephone: "+243 1",
      sameAs: ["https://facebook.com/x"],
    });
  });

  it("describes events and articles without empty properties", () => {
    const event = eventJsonLd({ name: "E", url: "u", startsAt: "2026-12-02T00:00:00+02:00", organizer: "SLM" });
    expect(event).not.toHaveProperty("location");
    expect(event).not.toHaveProperty("endDate");
    expect(event.startDate).toBe("2026-12-02T00:00:00+02:00");

    const article = articleJsonLd({ headline: "H", url: "u", publishedAt: "2026-12-01T10:00:00Z", publisher: "SLM" });
    expect(article.dateModified).toBe("2026-12-01T10:00:00Z");
    expect(article).not.toHaveProperty("image");
  });

  it("emits a VideoObject only when video, date and thumbnail all exist", () => {
    expect(videoJsonLd({ name: "V", url: "u", videoUrl: "https://v", uploadDate: "2026-10-28" })).toBeNull();
    expect(videoJsonLd({ name: "V", url: "u", videoUrl: null, uploadDate: "2026-10-28", thumbnailUrl: "https://t" })).toBeNull();
    expect(
      videoJsonLd({ name: "V", url: "u", videoUrl: "https://v", uploadDate: "2026-10-28", thumbnailUrl: "https://t" }),
    ).toMatchObject({ "@type": "VideoObject", description: "V", contentUrl: "https://v" });
  });

  it("cannot close its script tag", () => {
    expect(serializeJsonLd({ name: "</script><script>alert(1)" })).not.toContain("<");
  });
});

describe("sitemap and robots", () => {
  it("lists every page in both languages with alternates and dates", () => {
    const xml = renderSitemap("https://slm.example", [{ path: "/" }, { path: "/news/a&b", lastModified: "2026-12-19T08:00:00Z" }], "fr");
    expect(xml.match(/<url>/g)).toHaveLength(4);
    expect(xml).toContain("<loc>https://slm.example/fr</loc>");
    expect(xml).toContain("<loc>https://slm.example/en/news/a&#38;b</loc>");
    expect(xml).toContain("<lastmod>2026-12-19</lastmod>");
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://slm.example/fr"/>');
  });

  it("keeps crawlers out of the staff area and closes a disabled site", () => {
    const robots = renderRobots("https://slm.example", true);
    expect(robots).toContain("Disallow: /fr/app");
    expect(robots).toContain("Disallow: /en/sign-in");
    expect(robots).toContain("Sitemap: https://slm.example/sitemap.xml");
    expect(renderRobots("https://slm.example", false)).toBe("User-agent: *\nDisallow: /\n");
  });
});

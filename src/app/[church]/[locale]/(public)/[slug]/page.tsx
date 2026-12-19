import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { markdownExcerpt } from "@/lib/markdown";
import { buildMetadata } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { COMING_SOON, LEGAL_NAV, RESERVED_SLUGS, type ComingSoonSlug } from "@/modules/website/navigation";
import { NotPublished, Prose, PublicPage, TranslationNotice } from "@/modules/website/public-page";
import { localize } from "@/lib/i18n-text";
import { getPage, getSections, getSiteIndex } from "@/modules/website/repository";

type Props = PageProps<"/[church]/[locale]/[slug]">;
type LegalSlug = (typeof LEGAL_NAV)[number];

const isComingSoon = (slug: string): slug is ComingSoonSlug => slug in COMING_SOON;
const isLegal = (slug: string): slug is LegalSlug => (LEGAL_NAV as readonly string[]).includes(slug);

/**
 * A slug that was not prerendered is rendered in full on its first request
 * (no empty shell first): the header and menus need the real URL.
 */
export const instant = false;

export async function generateStaticParams({ params }: { params: { church: string } }) {
  const pages = (await getSiteIndex(params.church)).pages.filter(
    (page) => page.type === "page" && !(RESERVED_SLUGS as readonly string[]).includes(page.slug),
  );
  return [...Object.keys(COMING_SOON), ...LEGAL_NAV, ...pages.map((page) => page.slug)].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, church, locale] = await Promise.all([params, getCurrentChurch(), getCurrentLocale()]);
  const page = await getPage(church.slug, locale, slug);
  // A "coming soon" section keeps its notice until the church publishes a page of information for it.
  if (isComingSoon(slug) && page?.type !== "page") {
    const t = await getTranslations("pages.comingSoon");
    return buildMetadata({ church, locale, path: `/${slug}`, title: t(`${COMING_SOON[slug]}.title`), noindex: true });
  }
  if (!page || page.type !== "page") {
    if (!isLegal(slug)) return {};
    const t = await getTranslations("nav");
    return buildMetadata({ church, locale, path: `/${slug}`, title: t(slug), noindex: true });
  }
  return buildMetadata({
    church,
    locale,
    path: `/${slug}`,
    title: page.seoTitle ?? page.title,
    description: page.seoDescription ?? page.excerpt ?? markdownExcerpt(page.body),
    image: page.image?.src,
    noindex: page.noindex,
  });
}

/**
 * One route for every top-level slug that is not a built-in page: the four
 * "coming soon" sections, privacy and terms, and any page published in the CMS.
 */
export default async function SlugPage({ params }: Props) {
  const [{ slug }, church, locale, common] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("common"),
  ]);

  const published = (RESERVED_SLUGS as readonly string[]).includes(slug) && !isComingSoon(slug) ? null : await getPage(church.slug, locale, slug);

  if (isComingSoon(slug) && published?.type !== "page") {
    const t = await getTranslations("pages.comingSoon");
    return (
      <PublicPage
        band={slug}
        title={t(`${COMING_SOON[slug]}.title`)}
        intro={t(`${COMING_SOON[slug]}.body`, { church: church.name })}
        eyebrow={<Badge icon="clock">{common("comingSoon")}</Badge>}
      >
        <p className="text-body-lg text-neutral-700">{t("note")}</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/contact" className={buttonClasses("primary")}>
            {t("contact")}
          </Link>
          <Link href="/" className={buttonClasses("secondary")}>
            {t("home")}
          </Link>
        </div>
      </PublicPage>
    );
  }

  if ((RESERVED_SLUGS as readonly string[]).includes(slug) && !isComingSoon(slug)) notFound();
  const page = published;

  if (!page || page.type !== "page") {
    if (!isLegal(slug)) notFound();
    const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("pages.legal")]);
    return (
      <PublicPage band={slug} title={nav(slug)}>
        <NotPublished>{t("empty", { church: church.name })}</NotPublished>
        <Link href="/contact" className={buttonClasses("secondary", "self-start")}>
          {t("contact")}
        </Link>
      </PublicPage>
    );
  }

  const [site, ministries, { departments }] = await Promise.all([
    getTranslations("site"),
    getTranslations("pages.ministries"),
    getSections(church.slug),
  ]);
  // A page that a department card points at is that department's page.
  const department = departments?.items.find((item) => item.page === slug);
  const kind = department ? localize(department.kind, locale)?.text : null;
  // A landscape photo becomes the page's header; an upright one (a portrait, a poster) is shown whole beside the text.
  const upright = page.image ? (page.image.height ?? 0) > (page.image.width ?? 1) : false;
  const aside = (upright && page.image) || department;
  return (
    <PublicPage
      width={aside ? "wide" : "narrow"}
      band={department ? "ministries" : slug}
      image={upright ? null : page.image}
      title={page.title}
      intro={page.excerpt}
      eyebrow={kind ?? (department ? ministries("title") : undefined)}
    >
      <div className={aside ? "grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16" : "flex flex-col gap-10"}>
        <div className="flex min-w-0 flex-col gap-8">
          {!page.translated && <TranslationNotice>{site("translationNotice")}</TranslationNotice>}
          {page.body ? <Prose markdown={page.body} /> : <NotPublished>{common("notPublished")}</NotPublished>}
        </div>
        {aside && (
          <aside className="flex flex-col gap-6 self-start lg:sticky lg:top-28">
            {upright && page.image && (
              <Image
                src={page.image.src}
                alt={page.image.alt}
                width={page.image.width ?? 640}
                height={page.image.height ?? 800}
                sizes="(min-width: 1024px) 320px, 100vw"
                className="w-full max-w-sm rounded-lg shadow-elev-3"
              />
            )}
            {department && (
              <div className="flex flex-col items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-6">
                {localize(department.when, locale)?.text && (
                  <p className="flex items-start gap-2 text-body-sm font-semibold text-accent">
                    <Icon name="clock" className="mt-0.5 size-4 shrink-0" />
                    {localize(department.when, locale)?.text}
                  </p>
                )}
                <p className="font-poster text-h1 leading-tight">{ministries("join")}</p>
                <Link href="/contact" className={buttonClasses("primary", "w-full")}>
                  {ministries("joinLink")}
                </Link>
              </div>
            )}
            {department && (
              <Link href="/ministries" className="flex min-h-11 items-center gap-1 self-start text-body font-semibold text-link hover:underline">
                <Icon name="chevron" className="size-4 rotate-180" />
                {ministries("back")}
              </Link>
            )}
          </aside>
        )}
      </div>
    </PublicPage>
  );
}

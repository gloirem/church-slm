import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { markdownExcerpt } from "@/lib/markdown";
import { buildMetadata } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { COMING_SOON, LEGAL_NAV, RESERVED_SLUGS, type ComingSoonSlug } from "@/modules/website/navigation";
import { NotPublished, Prose, PublicPage, TranslationNotice } from "@/modules/website/public-page";
import { getPage, getSiteIndex } from "@/modules/website/repository";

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
  if (isComingSoon(slug)) {
    const t = await getTranslations("pages.comingSoon");
    return buildMetadata({ church, locale, path: `/${slug}`, title: t(`${COMING_SOON[slug]}.title`), noindex: true });
  }
  const page = await getPage(church.slug, locale, slug);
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

  if (isComingSoon(slug)) {
    const t = await getTranslations("pages.comingSoon");
    return (
      <PublicPage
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

  if ((RESERVED_SLUGS as readonly string[]).includes(slug)) notFound();
  const page = await getPage(church.slug, locale, slug);

  if (!page || page.type !== "page") {
    if (!isLegal(slug)) notFound();
    const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("pages.legal")]);
    return (
      <PublicPage title={nav(slug)}>
        <NotPublished>{t("empty", { church: church.name })}</NotPublished>
        <Link href="/contact" className={buttonClasses("secondary", "self-start")}>
          {t("contact")}
        </Link>
      </PublicPage>
    );
  }

  const site = await getTranslations("site");
  return (
    <PublicPage title={page.title} intro={page.excerpt}>
      {!page.translated && <TranslationNotice>{site("translationNotice")}</TranslationNotice>}
      {page.body ? <Prose markdown={page.body} /> : <NotPublished>{common("notPublished")}</NotPublished>}
    </PublicPage>
  );
}

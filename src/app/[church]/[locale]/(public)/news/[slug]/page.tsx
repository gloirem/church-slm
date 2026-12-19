import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { markdownExcerpt } from "@/lib/markdown";
import { absoluteUrl, articleJsonLd, buildMetadata, siteOrigin } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { JsonLd, Prose, PublicPage, TranslationNotice } from "@/modules/website/public-page";
import { getPage, getSiteIndex } from "@/modules/website/repository";
import { ShareLinks } from "@/modules/website/share-links";

type Props = PageProps<"/[church]/[locale]/news/[slug]">;

const NONE = "__none__";

/**
 * A slug that was not prerendered is rendered in full on its first request
 * (no empty shell first): the header and menus need the real URL.
 */
export const instant = false;

export async function generateStaticParams({ params }: { params: { church: string } }) {
  const articles = (await getSiteIndex(params.church)).pages.filter((page) => page.type === "article");
  return articles.length > 0 ? articles.slice(0, 50).map((article) => ({ slug: article.slug })) : [{ slug: NONE }];
}

async function findArticle(params: Props["params"]) {
  const [{ slug }, church, locale] = await Promise.all([params, getCurrentChurch(), getCurrentLocale()]);
  const article = await getPage(church.slug, locale, slug);
  return { church, locale, article: article?.type === "article" ? article : null };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { church, locale, article } = await findArticle(params);
  if (!article) return {};
  return buildMetadata({
    church,
    locale,
    path: `/news/${article.slug}`,
    title: article.seoTitle ?? article.title,
    description: article.seoDescription ?? article.excerpt ?? markdownExcerpt(article.body),
    noindex: article.noindex,
    type: "article",
    publishedTime: article.publishedAt,
  });
}

export default async function ArticlePage({ params }: Props) {
  const [{ church, locale, article }, t, site] = await Promise.all([
    findArticle(params),
    getTranslations("pages.news"),
    getTranslations("site"),
  ]);
  if (!article) notFound();
  const url = absoluteUrl(siteOrigin(church), locale, `/news/${article.slug}`);

  return (
    <PublicPage
      band="news"
      title={article.title}
      intro={article.excerpt}
      eyebrow={article.publishedAt ? formatLongDate(article.publishedAt, locale, church.timeZone) : t("title")}
    >
      <JsonLd
        data={articleJsonLd({
          headline: article.title,
          url,
          publishedAt: article.publishedAt,
          modifiedAt: article.updatedAt,
          description: article.excerpt ?? markdownExcerpt(article.body, 300),
          publisher: church.name,
        })}
      />
      {!article.translated && <TranslationNotice>{site("translationNotice")}</TranslationNotice>}
      <Prose markdown={article.body} />
      <ShareLinks
        url={url}
        title={article.title}
        labels={{
          title: site("share.title"),
          whatsapp: site("share.whatsapp"),
          facebook: site("share.facebook"),
          email: site("share.email"),
        }}
      />
      <Link href="/news" className="flex min-h-11 items-center gap-1 self-start text-body font-semibold text-link hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        {t("back")}
      </Link>
    </PublicPage>
  );
}

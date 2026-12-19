import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ArticleCard } from "@/modules/website/cards";
import { NotPublished, Pagination, PublicPage } from "@/modules/website/public-page";
import { listArticles } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

type Props = PageProps<"/[church]/[locale]/news">;

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.news")]);
  return routeMetadata("/news", { title: t("title"), description: t("intro", { church: church.name }) });
}

async function Articles({ searchParams }: Pick<Props, "searchParams">) {
  const { page: raw } = await searchParams;
  const requested = Number.parseInt(Array.isArray(raw) ? raw[0] : (raw ?? ""), 10);
  const [church, locale, t, sermons] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.news"),
    getTranslations("pages.sermons.pagination"),
  ]);
  const result = await listArticles(church.slug, locale, requested > 0 && requested <= 500 ? requested : 1);

  if (result.items.length === 0) return <NotPublished>{t("empty")}</NotPublished>;
  return (
    <>
      <ul className="grid gap-4">
        {result.items.map((article) => (
          <li key={article.id} className="grid">
            <ArticleCard article={article} locale={locale} timeZone={church.timeZone} />
          </li>
        ))}
      </ul>
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(page) => (page > 1 ? `/news?page=${page}` : "/news")}
        labels={{
          nav: sermons("nav"),
          previous: sermons("previous"),
          next: sermons("next"),
          status: sermons("status", { page: result.page, pages: result.pageCount }),
        }}
      />
    </>
  );
}

export default async function NewsPage({ searchParams }: Props) {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.news")]);

  return (
    <PublicPage band="news" title={t("title")} intro={t("intro", { church: church.name })}>
      <Suspense fallback={<Skeleton className="h-40" />}>
        <Articles searchParams={searchParams} />
      </Suspense>
    </PublicPage>
  );
}

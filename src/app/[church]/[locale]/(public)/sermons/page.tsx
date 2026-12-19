import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { SermonCard } from "@/modules/website/cards";
import { NotPublished, Pagination, PublicPage } from "@/modules/website/public-page";
import { getSermonFacets, listSermons } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";
import {
  hasSermonFilters,
  parseSermonQuery,
  SERMON_LANGUAGES,
  sermonQueryString,
} from "@/modules/website/sermon-query";

type Props = PageProps<"/[church]/[locale]/sermons">;

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.sermons")]);
  return routeMetadata("/sermons", { title: t("title"), description: t("intro", { church: church.name }) });
}

/** Filters and results depend on the URL, so they render per request inside a Suspense boundary. */
async function Library({ searchParams }: Pick<Props, "searchParams">) {
  const query = parseSermonQuery(await searchParams);
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.sermons")]);
  const [facets, result] = await Promise.all([
    getSermonFacets(church.slug, locale),
    listSermons(church.slug, locale, query),
  ]);
  const languages = { fr: t("languages.fr"), en: t("languages.en"), other: t("languages.other") };
  const filtered = hasSermonFilters(query);

  return (
    <>
      <form
        method="get"
        action={localizePath(locale, "/sermons")}
        role="search"
        aria-label={t("filters.title")}
        className="grid gap-4 rounded-lg border border-neutral-200 bg-neutral-0 p-5 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto] lg:items-end"
      >
        <Input id="q" name="q" type="search" label={t("filters.search")} defaultValue={query.q} maxLength={80} />
        <Select id="series" name="series" label={t("filters.series")} defaultValue={query.series}>
          <option value="">{t("filters.allSeries")}</option>
          {facets.series.map((series) => (
            <option key={series.slug} value={series.slug}>
              {series.title}
            </option>
          ))}
        </Select>
        <Select id="speaker" name="speaker" label={t("filters.speaker")} defaultValue={query.speaker}>
          <option value="">{t("filters.allSpeakers")}</option>
          {facets.speakers.map((speaker) => (
            <option key={speaker} value={speaker}>
              {speaker}
            </option>
          ))}
        </Select>
        <Select id="language" name="language" label={t("filters.language")} defaultValue={query.language}>
          <option value="">{t("filters.allLanguages")}</option>
          {SERMON_LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {languages[language]}
            </option>
          ))}
        </Select>
        <button type="submit" className={buttonClasses("primary", "sm:col-span-2 lg:col-span-1")}>
          <Icon name="search" className="size-4" />
          {t("filters.apply")}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-body-sm font-medium text-neutral-600">
          {t("count", { count: result.total })}
        </p>
        {filtered && (
          <Link href="/sermons" className="flex min-h-11 items-center text-body-sm font-semibold text-link hover:underline">
            {t("filters.clear")}
          </Link>
        )}
      </div>

      {result.items.length > 0 ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((sermon) => (
            <li key={sermon.id} className="grid">
              <SermonCard
                sermon={sermon}
                locale={locale}
                labels={{ video: t("formats.video"), audio: t("formats.audio"), languages }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <NotPublished>{filtered ? t("noMatch") : t("empty")}</NotPublished>
      )}

      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(page) => `/sermons${sermonQueryString({ ...query, page })}`}
        labels={{
          nav: t("pagination.nav"),
          previous: t("pagination.previous"),
          next: t("pagination.next"),
          status: t("pagination.status", { page: result.page, pages: result.pageCount }),
        }}
      />
    </>
  );
}

function LibrarySkeleton() {
  return (
    <>
      <Skeleton className="h-24" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-80" />
        ))}
      </div>
    </>
  );
}

export default async function SermonsPage({ searchParams }: Props) {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.sermons")]);

  return (
    <PublicPage band="sermons" width="wide" title={t("title")} intro={t("intro", { church: church.name })}>
      <Suspense fallback={<LibrarySkeleton />}>
        <Library searchParams={searchParams} />
      </Suspense>
    </PublicPage>
  );
}

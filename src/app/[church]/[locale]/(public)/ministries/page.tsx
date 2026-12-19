import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { DepartmentCard } from "@/modules/website/cards";
import { getImages, getPage, getSections } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, locale, t] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.ministries"),
  ]);
  const intro = localize((await getSections(church.slug)).departments?.intro, locale)?.text;
  return routeMetadata("/ministries", { title: t("title"), description: intro ?? t("intro", { church: church.name }) });
}

export default async function MinistriesPage() {
  const [church, locale, t] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.ministries"),
  ]);
  const [page, { departments }] = await Promise.all([getPage(church.slug, locale, "ministries"), getSections(church.slug)]);
  const text = (value: unknown) => localize(value, locale)?.text ?? null;
  const images = await getImages(church.slug, locale, departments?.items.map((item) => item.image) ?? []);

  return (
    <PublicPage
      band="ministries"
      width="wide"
      eyebrow={t("title")}
      title={text(departments?.headline) ?? t("title")}
      intro={text(departments?.intro) ?? t("intro", { church: church.name })}
    >
      {departments ? (
        <ul className="grid auto-rows-[22rem] gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {departments.items.map((item, index) => (
            <li key={index} className="grid">
              <DepartmentCard
                name={text(item.name) ?? ""}
                text={text(item.text)}
                kind={text(item.kind)}
                meta={text(item.when)}
                href={item.page ? `/${item.page}` : null}
                image={item.image ? (images[item.image] ?? null) : null}
                number={index + 1}
                sizes="(min-width: 1152px) 370px, (min-width: 640px) 50vw, 100vw"
              />
            </li>
          ))}
        </ul>
      ) : (
        !page?.body && <NotPublished>{t("empty")}</NotPublished>
      )}
      <CmsBody church={church.slug} locale={locale} slug="ministries" />
      <div className="flex flex-col items-start gap-2 rounded-lg bg-brand-soft p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <p className="font-poster text-h1">{t("join")}</p>
        <ArrowLink href="/contact">{t("joinLink")}</ArrowLink>
      </div>
    </PublicPage>
  );
}

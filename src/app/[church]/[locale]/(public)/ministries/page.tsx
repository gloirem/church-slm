import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getPage, getSections } from "@/modules/website/repository";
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

  return (
    <PublicPage
      width="wide"
      eyebrow={t("title")}
      title={text(departments?.headline) ?? t("title")}
      intro={text(departments?.intro) ?? t("intro", { church: church.name })}
    >
      {departments ? (
        <ol className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {departments.items.map((item, index) => (
            <li key={index} className="flex gap-5 border-t border-neutral-200 py-6">
              <span aria-hidden="true" className="w-8 shrink-0 font-serif text-h2 font-semibold text-accent tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="flex flex-col gap-2">
                <h2 className="font-serif text-h2 font-semibold text-balance">{text(item.name)}</h2>
                <p className="text-body text-neutral-600">{text(item.text)}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        !page?.body && <NotPublished>{t("empty")}</NotPublished>
      )}
      <CmsBody church={church.slug} locale={locale} slug="ministries" />
      <div className="flex flex-col items-start gap-2 rounded-lg bg-brand-soft p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <p className="font-serif text-h2 font-semibold">{t("join")}</p>
        <ArrowLink href="/contact">{t("joinLink")}</ArrowLink>
      </div>
    </PublicPage>
  );
}

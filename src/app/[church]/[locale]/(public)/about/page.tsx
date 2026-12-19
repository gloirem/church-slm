import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getPage, getProfile, getSections } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.about")]);
  return routeMetadata("/about", { title: t("title"), description: t("intro", { church: church.name }) });
}

export default async function AboutPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.about")]);
  const [profile, page, sections] = await Promise.all([
    getProfile(church.slug, locale),
    getPage(church.slug, locale, "about"),
    getSections(church.slug),
  ]);
  const { about, vision, mission, footer } = sections;
  const text = (value: unknown) => localize(value, locale)?.text ?? null;
  const description = text(about?.church_description) ?? profile.pastorMessage;
  const values = mission?.values[locale] ?? [];

  return (
    <PublicPage
      title={t("title")}
      intro={description ?? t("intro", { church: church.name })}
      eyebrow={text(footer?.tagline)}
    >
      {vision && (
          <section aria-labelledby="vision" className="flex flex-col gap-4">
            <p className="eyebrow text-accent">{text(vision.eyebrow)}</p>
            <h2 id="vision" className="font-serif text-h1 font-semibold text-balance">
              {text(vision.headline)}
            </h2>
            <p className="font-serif text-h2 text-neutral-900">{text(vision.text)}</p>
          </section>
      )}

      {mission && (
          <section aria-labelledby="mission" className="flex flex-col gap-6 border-t border-neutral-200 pt-10">
            <div className="flex flex-col gap-4">
              <p className="eyebrow text-accent">{text(mission.eyebrow)}</p>
              <h2 id="mission" className="font-serif text-h1 font-semibold text-balance">
                {text(mission.headline)}
              </h2>
              <p className="text-body-lg text-neutral-600">{text(mission.intro)}</p>
            </div>
            <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
              {mission.pillars.map((pillar, index) => (
                <li key={index} className="flex flex-col gap-2 border-t-2 border-neutral-900 pt-4">
                  <span aria-hidden="true" className="font-serif text-h3 font-semibold text-accent tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="font-serif text-h2 font-semibold">{text(pillar.title)}</h3>
                  <p className="text-body text-neutral-600">{text(pillar.text)}</p>
                </li>
              ))}
            </ol>
          </section>
      )}

      {values.length > 0 && (
          <section aria-labelledby="values" className="flex flex-col gap-4 border-t border-neutral-200 pt-10">
            <h2 id="values" className="eyebrow text-accent">
              {t("values")}
            </h2>
            <ul className="flex flex-wrap gap-x-8 gap-y-2">
              {values.map((value) => (
                <li key={value} className="flex items-center gap-3 font-serif text-h2 font-semibold">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                  <span className="first-letter:uppercase">{value}</span>
                </li>
              ))}
            </ul>
          </section>
      )}

      <CmsBody church={church.slug} locale={locale} slug="about" />
      {!vision && !mission && !page?.body && <NotPublished>{t("empty")}</NotPublished>}

      <div className="flex flex-wrap gap-x-8 border-t border-neutral-200 pt-6">
        <ArrowLink href="/leadership">{t("leadershipLink")}</ArrowLink>
        <ArrowLink href="/ministries">{t("ministriesLink")}</ArrowLink>
      </div>
    </PublicPage>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { NotPublished, PublicPage } from "@/modules/website/public-page";
import { getImages, getPage, getProfile, getSections } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.leadership")]);
  return routeMetadata("/leadership", { title: t("title"), description: t("intro", { church: church.name }) });
}

export default async function LeadershipPage() {
  const [church, locale, t] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.leadership"),
  ]);
  const [profile, page, { about, about_page: detail }, appointmentPage] = await Promise.all([
    getProfile(church.slug, locale),
    getPage(church.slug, locale, "leadership"),
    getSections(church.slug),
    getPage(church.slug, locale, "appointment"),
  ]);
  const photoId = detail?.image;
  const photo = photoId ? (await getImages(church.slug, locale, [photoId]))[photoId] : null;
  const leadershipText = localize(detail?.leadership?.text, locale)?.text ?? null;
  const names = profile.pastorName;
  const title = profile.pastorTitle;
  // The pastor's own message when there is one, else the church's presentation.
  const message = profile.pastorMessage ?? localize(about?.church_description, locale)?.text ?? null;

  return (
    <PublicPage band="leadership" width={photo ? "wide" : "narrow"} title={t("title")} intro={t("intro", { church: church.name })}>
      {names ? (
        <Card
          className={`grid items-center gap-8 bg-brand-soft p-6 md:p-10 ${photo ? "md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-12" : ""}`}
        >
          {photo && (
            <Image
              src={photo.src}
              alt={photo.alt}
              width={photo.width ?? 800}
              height={photo.height ?? 1000}
              preload
              sizes="(min-width: 1152px) 420px, (min-width: 768px) 40vw, 100vw"
              className="aspect-[4/5] w-full rounded-lg object-cover object-top"
            />
          )}
          <div className="flex flex-col items-start gap-4">
            {title && <p className="eyebrow text-accent">{title}</p>}
            <h2 className="font-serif text-display-sm font-semibold text-balance">{names}</h2>
            {message && <p className="text-body-lg text-neutral-700">{message}</p>}
            {leadershipText && <p className="text-body text-neutral-700">{leadershipText}</p>}
            <Link href={appointmentPage ? "/appointment" : "/contact"} className={buttonClasses("primary", "mt-2")}>
              {t("appointment")}
            </Link>
          </div>
        </Card>
      ) : (
        !page?.body && <NotPublished>{t("empty")}</NotPublished>
      )}
      <CmsBody church={church.slug} locale={locale} slug="leadership" />
    </PublicPage>
  );
}

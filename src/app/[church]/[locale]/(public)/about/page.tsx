import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getImages, getPage, getProfile, getSections } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.about")]);
  const intro = localize((await getSections(church.slug)).about_page?.intro, locale)?.text;
  return routeMetadata("/about", { title: t("title"), description: intro ?? t("intro", { church: church.name }) });
}

const BLOCK = "flex flex-col gap-4 border-t border-neutral-200 pt-10";

export default async function AboutPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.about")]);
  const [profile, page, sections] = await Promise.all([
    getProfile(church.slug, locale),
    getPage(church.slug, locale, "about"),
    getSections(church.slug),
  ]);
  const { about, vision, mission, footer, about_page: detail } = sections;
  const text = (value: unknown) => localize(value, locale)?.text ?? null;
  const description = text(detail?.intro) ?? text(about?.church_description) ?? profile.pastorMessage;
  const values = mission?.values[locale] ?? [];
  const images = await getImages(church.slug, locale, [detail?.image, detail?.leadership?.image]);
  const photo = detail?.image ? images[detail.image] : null;
  const leaderPhoto = detail?.leadership?.image ? images[detail.leadership.image] : null;
  const { who, story, covenant, beliefs, leadership } = detail ?? {};
  const valueDetails = detail?.values;

  return (
    <PublicPage
      band="about"
      width="wide"
      title={text(detail?.headline) ?? t("title")}
      intro={description ?? t("intro", { church: church.name })}
      eyebrow={text(footer?.tagline) ?? t("title")}
    >
      {(photo || who || story || covenant) && (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          {photo && (
            <figure className="flex flex-col gap-3 self-start">
              <Image
                src={photo.src}
                alt={photo.alt}
                width={photo.width ?? 800}
                height={photo.height ?? 1000}
                preload
                sizes="(min-width: 1152px) 440px, (min-width: 1024px) 40vw, 100vw"
                className="aspect-[4/5] w-full rounded-lg object-cover object-top"
              />
              {profile.pastorName && <figcaption className="text-body-sm text-neutral-600">{profile.pastorName}</figcaption>}
            </figure>
          )}
          <div className="flex flex-col gap-10">
            {who && (
              <section aria-labelledby="who" className="flex flex-col gap-4">
                <p className="eyebrow text-accent">{text(who.eyebrow)}</p>
                <h2 id="who" className="font-poster text-display-sm text-accent uppercase md:text-display">
                  {text(who.headline)}
                </h2>
                <p className="text-body-lg text-neutral-700">{text(who.text)}</p>
              </section>
            )}
            {story && (
              <section aria-labelledby="story" className={BLOCK}>
                <h2 id="story" className="eyebrow text-accent">
                  {text(story.eyebrow)}
                </h2>
                <p className="text-body-lg text-neutral-700">{text(story.text)}</p>
              </section>
            )}
            {covenant && (
              <section aria-labelledby="covenant" className={BLOCK}>
                <h2 id="covenant" className="eyebrow text-accent">
                  {text(covenant.eyebrow)}
                </h2>
                <blockquote className="border-l-2 border-accent pl-5">
                  <p className="font-poster text-h1 text-neutral-900 md:text-display-sm">{text(covenant.verse)}</p>
                  <footer className="mt-3 text-body-sm font-semibold text-neutral-600">{text(covenant.reference)}</footer>
                </blockquote>
              </section>
            )}
          </div>
        </div>
      )}

      {vision && (
        <section aria-labelledby="vision" className={detail ? BLOCK : "flex flex-col gap-4"}>
          <p className="eyebrow text-accent">{text(vision.eyebrow)}</p>
          <h2 id="vision" className="font-poster text-display-sm text-accent uppercase md:text-display">
            {text(vision.headline)}
          </h2>
          <p className="max-w-4xl text-h2 text-neutral-900">{text(vision.text)}</p>
        </section>
      )}

      {mission && (
        <section aria-labelledby="mission" className="flex flex-col gap-6 border-t border-neutral-200 pt-10">
          <div className="flex max-w-3xl flex-col gap-4">
            <p className="eyebrow text-accent">{text(mission.eyebrow)}</p>
            <h2 id="mission" className="font-poster text-display-sm text-accent uppercase md:text-display">
              {text(mission.headline)}
            </h2>
            <p className="text-body-lg text-neutral-600">{text(mission.intro)}</p>
          </div>
          <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {mission.pillars.map((pillar, index) => (
              <li key={index} className="flex flex-col gap-2 border-t-2 border-accent pt-4">
                <span aria-hidden="true" className="font-poster text-display leading-none text-accent tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="font-serif text-h2 font-semibold">{text(pillar.title)}</h3>
                <p className="text-body text-neutral-600">{text(pillar.text)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {beliefs && beliefs.items.length > 0 && (
        <section aria-labelledby="beliefs" className="flex flex-col gap-6 border-t border-neutral-200 pt-10">
          <div className="flex flex-col gap-4">
            <p className="eyebrow text-accent">{text(beliefs.eyebrow)}</p>
            <h2 id="beliefs" className="font-poster text-display-sm text-accent uppercase md:text-display">
              {text(beliefs.headline)}
            </h2>
          </div>
          <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {beliefs.items.map((item, index) => (
              <li key={index} className="flex flex-col gap-2 rounded-lg border border-neutral-200 bg-neutral-0 p-6">
                <span aria-hidden="true" className="font-poster text-display leading-none text-accent tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="font-serif text-h2 font-semibold">{text(item.title)}</h3>
                <p className="text-body text-neutral-700">{text(item.text)}</p>
                <p className="mt-auto pt-2 text-body-sm font-semibold text-neutral-600">{text(item.reference)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {valueDetails && valueDetails.items.length > 0 ? (
        <section aria-labelledby="values" className="flex flex-col gap-6 border-t border-neutral-200 pt-10">
          <div className="flex flex-col gap-4">
            <p className="eyebrow text-accent">{text(valueDetails.eyebrow) ?? t("values")}</p>
            <h2 id="values" className="font-poster text-display-sm text-accent uppercase md:text-display">
              {text(valueDetails.headline)}
            </h2>
          </div>
          <ul className="grid gap-x-8 gap-y-6 md:grid-cols-3">
            {valueDetails.items.map((item, index) => (
              <li key={index} className="flex flex-col gap-2 border-t-2 border-accent pt-4">
                <h3 className="font-serif text-h2 font-semibold">{text(item.title)}</h3>
                <p className="text-body text-neutral-600">{text(item.text)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        values.length > 0 && (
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
        )
      )}

      {leadership && (
        <section
          aria-labelledby="leadership"
          className="grid items-center gap-8 rounded-lg bg-brand-soft p-6 md:grid-cols-[minmax(0,0.6fr)_minmax(0,1.4fr)] md:gap-12 md:p-10"
        >
          {leaderPhoto && (
            <Image
              src={leaderPhoto.src}
              alt={leaderPhoto.alt}
              width={leaderPhoto.width ?? 640}
              height={leaderPhoto.height ?? 960}
              sizes="(min-width: 768px) 300px, 100vw"
              className="aspect-[4/5] w-full max-w-xs rounded-lg object-cover object-top"
            />
          )}
          <div className="flex flex-col items-start gap-4">
            <p className="eyebrow text-accent">{text(leadership.eyebrow)}</p>
            <h2 id="leadership" className="font-poster text-display-sm text-accent uppercase md:text-display">
              {text(leadership.headline)}
            </h2>
            <p className="text-body-lg text-neutral-700">{text(leadership.text)}</p>
            <ArrowLink href="/leadership">{t("leadershipLink")}</ArrowLink>
          </div>
        </section>
      )}

      <CmsBody church={church.slug} locale={locale} slug="about" />
      {!detail && !vision && !mission && !page?.body && <NotPublished>{t("empty")}</NotPublished>}

      <div className="flex flex-wrap gap-x-8 border-t border-neutral-200 pt-6">
        {!leadership && <ArrowLink href="/leadership">{t("leadershipLink")}</ArrowLink>}
        <ArrowLink href="/ministries">{t("ministriesLink")}</ArrowLink>
        <ArrowLink href="/gallery">{t("galleryLink")}</ArrowLink>
        <ArrowLink href="/visit">{t("visitLink")}</ArrowLink>
      </div>
    </PublicPage>
  );
}

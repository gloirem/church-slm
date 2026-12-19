import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatMonthYear } from "@/lib/format";
import { splitCitation, splitHeadline } from "@/lib/headline";
import { localize } from "@/lib/i18n-text";
import { markdownExcerpt } from "@/lib/markdown";
import { absoluteUrl, buildMetadata, churchJsonLd, siteOrigin } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getSectionPhotos } from "@/modules/website/appearance";
import { DepartmentCard, EventCard } from "@/modules/website/cards";
import { ArrowLink, Backdrop, JsonLd, NotPublished, SectionIntro } from "@/modules/website/public-page";
import {
  getAnnouncements,
  getEvents,
  getImages,
  getNextService,
  getPage,
  getProfile,
  getSections,
  getServiceSlots,
  listSermons,
} from "@/modules/website/repository";
import { ServiceTimes, slotHours } from "@/modules/website/service-times";
import type { MediaImage } from "@/modules/website/types";

export async function generateMetadata(): Promise<Metadata> {
  const [church, locale] = await Promise.all([getCurrentChurch(), getCurrentLocale()]);
  const profile = await getProfile(church.slug, locale);
  return buildMetadata({
    church,
    locale,
    path: "/",
    description: profile.welcomeMessage,
    image: profile.hero?.src,
  });
}

const SECTION = "mx-auto w-full max-w-6xl px-5 py-20 md:py-28";

function ContactLine({ icon, href, children }: { icon: IconName; href: string; children: string }) {
  return (
    <a
      href={href}
      rel="noopener noreferrer"
      className="flex min-h-11 items-center gap-3 rounded-md text-body font-medium text-white underline-offset-4 hover:underline"
    >
      <Icon name={icon} className="size-5 shrink-0 text-accent" />
      <span className="[overflow-wrap:anywhere]">{children}</span>
    </a>
  );
}

/** A photograph in a rounded frame, or the church's colours while it has none. */
function Frame({ image, sizes, className, position = "object-center" }: { image: MediaImage | null; sizes: string; className: string; position?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-lg bg-ink ${className}`}>
      {image ? (
        <Image src={image.src} alt={image.alt} fill sizes={sizes} className={`object-cover ${position}`} />
      ) : (
        <div aria-hidden="true" className="photo-fallback absolute inset-0" />
      )}
    </div>
  );
}

export default async function HomePage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("home")]);
  const [profile, slots, next, events, sermons, announcements, sections, photos] = await Promise.all([
    getProfile(church.slug, locale),
    getServiceSlots(church.slug, locale),
    getNextService(church.slug, locale, church.timeZone),
    getEvents(church.slug, locale),
    listSermons(church.slug, locale, { q: "", series: "", speaker: "", language: "", page: 1 }),
    getAnnouncements(church.slug, locale),
    getSections(church.slug),
    getSectionPhotos(church.slug, locale),
  ]);
  const { hero, about, vision, mission, departments, magazine, closing_call: closing, about_page: aboutPage, footer } = sections;
  const text = (value: unknown) => localize(value, locale)?.text ?? null;
  const [images, appointmentPage] = await Promise.all([
    getImages(church.slug, locale, [
      aboutPage?.image,
      ...(departments?.items.map((item) => item.image) ?? []),
      ...(magazine?.issues.map((issue) => issue.image) ?? []),
    ]),
    getPage(church.slug, locale, "appointment"),
  ]);
  const image = (id: string | null | undefined) => (id ? (images[id] ?? null) : null);
  const pastorsPhoto = image(aboutPage?.image);
  const mainSlots = slots.filter((slot) => slot.isMain);
  const directions = profile.social.maps;

  const { address, landmark } = profile;
  const [visitLabel, appointmentLabel, watchLabel] = hero?.actions.map(text) ?? [];
  const values = mission?.values[locale] ?? [];
  const latestSermon = sermons.items[0];
  // What is on now, then what comes next; recent events complete the list while the calendar is short.
  const agenda = [
    ...events.current.map((event) => ({ event, badge: t("event.current") })),
    ...events.upcoming.map((event) => ({ event, badge: undefined })),
    ...events.past.map((event) => ({ event, badge: t("agenda.past") })),
  ].slice(0, 3);
  const pastors = {
    names: profile.pastorName,
    title: profile.pastorTitle,
    description: text(about?.church_description) ?? profile.pastorMessage,
  };
  // A large first tile fills the grid exactly when the others come in fours (5, 9, 13… departments).
  const leadTile = ((departments?.items.length ?? 0) - 1) % 4 === 0;
  const origin = siteOrigin(church);
  const headline = profile.welcomeHeadline ? splitHeadline(profile.welcomeHeadline) : null;
  const verse = text(footer?.verse) ? splitCitation(text(footer?.verse)!) : null;
  const mapsHref = address
    ? (directions ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`)
    : null;

  return (
    <>
      <JsonLd
        data={churchJsonLd({
          name: church.name,
          url: absoluteUrl(origin, locale, "/"),
          address,
          phone: profile.phone,
          email: profile.email,
          logo: profile.logo?.src,
          sameAs: Object.values(profile.social),
        })}
      />

      {/* Hero: the photograph, the welcome, two actions, the next service */}
      <section className="on-photo relative isolate flex min-h-svh flex-col justify-end">
        <Backdrop
          image={profile.hero}
          scrim="scrim-hero"
          priority
          describe
          settle
          sizes="(max-width: 767px) 250vw, 100vw"
          position="object-[58%_center] md:object-center"
          frame="max-md:!h-[66%]"
        />
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-5 pt-28 pb-20 md:gap-8 md:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-12 lg:pb-16">
          <div className="flex max-w-3xl flex-col items-start gap-4 md:gap-5">
            <p className="eyebrow rise-in text-white">{text(hero?.eyebrow) ?? church.location?.[locale] ?? church.name}</p>
            <h1 className="font-poster rise-in text-poster [--rise:1]">
              {headline ? (
                <>
                  {headline.lead} <span className="text-accent">{headline.accent}</span>
                </>
              ) : (
                t.rich("welcome", { church: church.name, name: (chunks) => <span className="text-accent">{chunks}</span> })
              )}
            </h1>
            <p className="rise-in max-w-xl text-body text-white/90 [--rise:2] md:text-body-lg">
              {profile.welcomeMessage ?? t("welcomeFallback")}
            </p>
            <div className="rise-in mt-1 flex w-full flex-col gap-3 [--rise:3] sm:w-auto sm:flex-row md:mt-2">
              <Link href="/visit" className={buttonClasses("primary", "px-6")}>
                {visitLabel ?? t("hero.visit")}
              </Link>
              <Link href="/live" className={buttonClasses("onPhoto", "px-6")}>
                <Icon name="play" className="size-4" />
                {watchLabel ?? t("hero.watch")}
              </Link>
            </div>
          </div>

          <div
            role="region"
            aria-labelledby="next-service"
            className="rise-in flex flex-col gap-2 rounded-lg border border-white/15 bg-ink/75 px-5 py-3 backdrop-blur-md md:py-4 [--rise:4] lg:min-w-72"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id="next-service" className="eyebrow flex items-center gap-2 text-accent">
                <Icon name="clock" className="size-4" />
                {t("nextService.title")}
              </h2>
              {next?.isToday && (
                <Badge tone="brand" icon="check">
                  {t("nextService.today")}
                </Badge>
              )}
            </div>
            {next ? (
              <>
                <p className="font-poster text-h1 first-letter:uppercase">
                  <time dateTime={next.date}>{formatDayAndMonth(next.date, locale)}</time>
                </p>
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-body font-semibold tabular-nums text-white/90">
                  {next.slots.map((slot) => (
                    <li key={slot.id} className="whitespace-nowrap">
                      {slotHours(slot, locale)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-body text-white/90">{t("nextService.empty")}</p>
            )}
          </div>
        </div>
      </section>

      {/* Strip: an announcement if there is one, and where the church meets */}
      <div className="on-photo border-y border-white/10 bg-ink">
        <div className="mx-auto flex max-w-7xl flex-col gap-x-10 gap-y-2 px-5 py-4 text-body-sm text-white/90 md:px-6 lg:flex-row lg:items-center lg:justify-between">
          {announcements[0] ? (
            <p aria-label={t("announcement")} className="flex items-start gap-2 lg:max-w-xl">
              <Icon name="megaphone" className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                <strong className="font-semibold text-white">{announcements[0].title}</strong>
                {announcements[0].body && ` — ${markdownExcerpt(announcements[0].body, 120)}`}
              </span>
            </p>
          ) : (
            (text(footer?.tagline) ?? church.location?.[locale]) && (
              <p className="font-poster text-h3 text-white">{text(footer?.tagline) ?? church.location?.[locale]}</p>
            )
          )}
          {address && mapsHref && (
            <a
              href={mapsHref}
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-2 underline-offset-4 hover:text-white hover:underline"
            >
              <Icon name="pin" className="size-4 shrink-0 text-accent" />
              <span>
                {address}
                {landmark && <span className="text-white/75"> · {landmark}</span>}
              </span>
            </a>
          )}
        </div>
      </div>

      {/* Vision */}
      {vision && (
        <section aria-labelledby="vision">
          <div className={`${SECTION} grid items-center gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] lg:gap-20`}>
            <div className="relative pr-10 pb-12 sm:pr-16">
              <Frame image={photos.vision ?? null} sizes="(min-width: 1024px) 440px, 90vw" className="aspect-[4/5] w-full" position="object-[55%_center]" />
              <Frame
                image={photos.mission ?? null}
                sizes="(min-width: 1024px) 240px, 45vw"
                className="!absolute right-0 bottom-0 aspect-square w-1/2 border-4 border-neutral-50 shadow-elev-3"
              />
            </div>
            <div className="flex flex-col items-start gap-6">
              <SectionIntro id="vision" eyebrow={text(vision.eyebrow)} title={text(vision.headline) ?? ""} accent />
              <p className="text-body-lg text-neutral-700">{text(vision.text)}</p>
              {values.length > 0 && (
                <ul aria-label={t("values")} className="flex flex-wrap gap-x-6 gap-y-2 border-t border-neutral-200 pt-6">
                  {values.map((value) => (
                    <li key={value} className="font-poster flex items-center gap-3 text-h2">
                      <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
                      <span className="first-letter:uppercase">{value}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/about" className={buttonClasses("secondary", "mt-2")}>
                {t("about.link")}
                <Icon name="chevron" className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Mission: four commitments, numbered */}
      {mission && (
        <section aria-labelledby="mission" className="surface-light bg-neutral-50">
          <div className={`${SECTION} flex flex-col gap-14`}>
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-20">
              <SectionIntro id="mission" eyebrow={text(mission.eyebrow)} title={text(mission.headline) ?? ""} />
              <p className="text-body-lg text-neutral-700 lg:pb-2">{text(mission.intro)}</p>
            </div>
            <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {mission.pillars.map((pillar, index) => (
                <li key={index} className="flex flex-col gap-3 border-t-2 border-neutral-900 pt-4">
                  <span aria-hidden="true" className="font-poster text-poster text-brand tabular-nums">
                    {index + 1}
                  </span>
                  <h3 className="font-poster text-h1">{text(pillar.title)}</h3>
                  <p className="text-body text-neutral-700">{text(pillar.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* Full-bleed band: the church's verse over a photograph */}
      {verse && (
        <section className="on-photo relative isolate flex min-h-[28rem] items-center md:min-h-[34rem]">
          <Backdrop image={photos.band ?? null} scrim="scrim-band" position="object-[60%_30%]" />
          <blockquote className="mx-auto w-full max-w-6xl px-5">
            <p className="font-poster max-w-3xl text-poster uppercase">{verse.quote}</p>
            {verse.reference && <footer className="font-poster mt-5 text-h1 text-accent">{verse.reference}</footer>}
          </blockquote>
        </section>
      )}

      {/* Pastors */}
      {pastors.names && (
        <section aria-labelledby="pastors" className="bg-neutral-0">
          <div className={`${SECTION} grid items-center gap-12 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-20`}>
            <div className="order-2 flex flex-col items-start gap-5 md:order-1">
              <p className="eyebrow text-neutral-600">{pastors.title ?? t("pastors.eyebrow")}</p>
              <h2 id="pastors" className="font-poster text-title text-accent uppercase">
                {pastors.names}
              </h2>
              {pastors.description && <p className="text-body-lg text-neutral-700">{pastors.description}</p>}
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                <Link href="/leadership" className={buttonClasses("primary")}>
                  {t("pastors.link")}
                </Link>
                <Link href={appointmentPage ? "/appointment" : "/contact"} className={buttonClasses("secondary")}>
                  {appointmentLabel ?? t("hero.appointment")}
                </Link>
              </div>
            </div>
            <div className="relative order-1 pt-4 pl-4 md:order-2">
              <span aria-hidden="true" className="absolute top-0 left-0 h-2/3 w-2/3 rounded-lg border-2 border-accent" />
              <Frame
                image={pastorsPhoto}
                sizes="(min-width: 1152px) 460px, (min-width: 768px) 42vw, 92vw"
                className="aspect-[4/5] w-full shadow-elev-3"
                position="object-top"
              />
            </div>
          </div>
        </section>
      )}

      {/* Departments: photo tiles */}
      {departments && (
        <section aria-labelledby="departments">
          <div className={`${SECTION} flex flex-col gap-10`}>
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <SectionIntro id="departments" title={text(departments.headline) ?? ""} intro={text(departments.intro)} accent />
              <ArrowLink href="/ministries" className="shrink-0">
                {t("departments.link")}
              </ArrowLink>
            </div>
            <ul
              className={`grid auto-rows-[15rem] grid-cols-2 gap-3 md:auto-rows-[17rem] md:gap-4 ${
                leadTile || departments.items.length % 3 !== 0 ? "lg:grid-cols-4" : "lg:grid-cols-3"
              }`}
            >
              {departments.items.map((item, index) => (
                <li key={index} className={leadTile && index === 0 ? "col-span-2 lg:row-span-2" : undefined}>
                  <DepartmentCard
                    name={text(item.name) ?? ""}
                    text={leadTile && index === 0 ? text(item.text) : null}
                    kind={text(item.kind)}
                    href={item.page ? `/${item.page}` : null}
                    image={image(item.image)}
                    number={index + 1}
                    sizes={leadTile && index === 0 ? "(min-width: 1024px) 560px, 100vw" : undefined}
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Latest message */}
      <section aria-labelledby="latest-message" className="on-photo relative isolate flex min-h-[32rem] items-end md:min-h-[38rem]">
        <Backdrop image={latestSermon?.thumbnail ?? photos.message ?? null} scrim="scrim-band" position="object-[70%_20%]" />
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-5 px-5 py-16 md:py-20">
          <h2 id="latest-message" className="eyebrow flex items-center gap-2 text-accent">
            <Icon name="audio" className="size-4" />
            {t("message.eyebrow")}
          </h2>
          {latestSermon ? (
            <>
              <p className="font-poster max-w-3xl text-title uppercase">{latestSermon.title}</p>
              <p className="text-body-lg text-white/90">
                {[
                  latestSermon.series?.title,
                  latestSermon.speaker,
                  latestSermon.preachedOn && formatLongDate(latestSermon.preachedOn, locale, "UTC"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                <Link href={`/sermons/${latestSermon.slug}`} className={buttonClasses("primary", "px-6")}>
                  <Icon name="play" className="size-4" />
                  {t("message.link")}
                </Link>
                <Link href="/sermons" className={buttonClasses("onPhoto", "px-6")}>
                  {t("message.all")}
                </Link>
              </div>
            </>
          ) : (
            <p className="text-body-lg text-white/90">{t("message.empty")}</p>
          )}
        </div>
      </section>

      {/* Agenda */}
      <section aria-labelledby="agenda" className="surface-light bg-neutral-50">
        <div className={`${SECTION} flex flex-col gap-10`}>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <SectionIntro id="agenda" title={t("agenda.title")} />
            <ArrowLink href="/events" className="shrink-0">
              {t("event.all")}
            </ArrowLink>
          </div>
          {agenda.length > 0 ? (
            <ul className="flex flex-col gap-4">
              {agenda.map(({ event, badge }) => (
                <li key={event.id} className="grid">
                  <EventCard event={event} locale={locale} timeZone={church.timeZone} badge={badge} />
                </li>
              ))}
            </ul>
          ) : (
            <NotPublished>{t("event.empty")}</NotPublished>
          )}
        </div>
      </section>

      {/* Magazine */}
      {magazine && (
        <section aria-labelledby="magazine">
          <div className={`${SECTION} grid items-center gap-12 lg:grid-cols-2 lg:gap-20`}>
            <div className="flex flex-col items-start gap-5">
              <p className="eyebrow text-neutral-600">{t("magazine.eyebrow")}</p>
              <h2 id="magazine" className="font-poster text-poster text-accent">
                {magazine.name}
              </h2>
              <p className="max-w-xl text-body-lg text-neutral-700">{text(magazine.description)}</p>
              {text(magazine.note) && <p className="max-w-xl text-body text-neutral-600">{text(magazine.note)}</p>}
              {profile.social.whatsappChannel && (
                <a href={profile.social.whatsappChannel} rel="noopener noreferrer" className={buttonClasses("primary", "mt-2")}>
                  <Icon name="chat" className="size-4" />
                  {t("magazine.channel")}
                </a>
              )}
            </div>
            <ol
              className={
                magazine.issues.some((issue) => image(issue.image)) ? "grid grid-cols-2 gap-4 self-start md:gap-6" : "flex flex-col self-end"
              }
            >
              {magazine.issues.map((issue, index) => {
                const cover = image(issue.image);
                return (
                  <li
                    key={issue.number}
                    className={
                      cover
                        ? `flex flex-col gap-3 ${index % 2 === 1 ? "mt-10" : ""}`
                        : "flex flex-col gap-1 border-t border-neutral-200 py-5 last:border-b"
                    }
                  >
                    {cover && (
                      <Image
                        src={cover.src}
                        alt={cover.alt}
                        width={cover.width ?? 600}
                        height={cover.height ?? 849}
                        sizes="(min-width: 1152px) 260px, (min-width: 1024px) 22vw, 45vw"
                        className="w-full rounded-md shadow-elev-3"
                      />
                    )}
                    <p className="eyebrow text-accent">
                      {t("magazine.issue", { number: issue.number })} · {formatMonthYear(issue.date, locale)}
                    </p>
                    <p className="font-poster text-h2">{text(issue.title)}</p>
                    {text(issue.subtitle) && <p className="text-body-sm text-neutral-600">{text(issue.subtitle)}</p>}
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      )}

      {/* Closing call over a photograph, with everything needed to come */}
      <section aria-labelledby="closing" className="on-photo relative isolate">
        <Backdrop image={photos.closing ?? profile.hero} scrim="scrim-band" position="object-[center_35%]" />
        <div className={`${SECTION} grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end lg:gap-20`}>
          <div className="flex flex-col items-start gap-5">
            {closing ? (
              <>
                <p className="eyebrow text-accent">{text(closing.eyebrow)}</p>
                <h2 id="closing" className="font-poster text-poster uppercase">
                  {text(closing.headline)}
                </h2>
              </>
            ) : (
              <>
                <h2 id="closing" className="font-poster text-title uppercase">
                  {t("closing.title")}
                </h2>
                <p className="text-body-lg text-white/90">{t("closing.body")}</p>
              </>
            )}
            <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link href="/visit" className={buttonClasses("primary", "px-6")}>
                {visitLabel ?? t("hero.visit")}
              </Link>
              <Link href="/contact" className={buttonClasses("onPhoto", "px-6")}>
                {t("closing.contact")}
              </Link>
            </div>
          </div>

          <div
            role="region"
            aria-labelledby="practical"
            className="surface-dark flex flex-col gap-6 rounded-lg border border-white/15 bg-ink/80 p-6 backdrop-blur-md md:p-8"
          >
            <h3 id="practical" className="eyebrow text-accent">
              {t("practical.title")}
            </h3>
            <div className="flex flex-col gap-2">
              <ServiceTimes slots={mainSlots} locale={locale} emptyLabel={t("nextService.empty")} />
              {mainSlots.length < slots.length && <ArrowLink href="/visit">{t("practical.week")}</ArrowLink>}
            </div>
            <div className="flex flex-col gap-1 border-t border-white/15 pt-5">
              {address && mapsHref ? (
                <ContactLine icon="pin" href={mapsHref}>
                  {landmark ? `${address} · ${landmark}` : address}
                </ContactLine>
              ) : (
                <p className="text-body text-white/90">{t("practical.addressEmpty")}</p>
              )}
              {profile.phone && (
                <ContactLine icon="phone" href={`tel:${profile.phone.replace(/[^+\d]/g, "")}`}>
                  {profile.phone}
                </ContactLine>
              )}
              {profile.whatsappUrl && (
                <ContactLine icon="chat" href={profile.whatsappUrl}>
                  {t("practical.whatsapp")}
                </ContactLine>
              )}
              {profile.email && (
                <ContactLine icon="mail" href={`mailto:${profile.email}`}>
                  {profile.email}
                </ContactLine>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

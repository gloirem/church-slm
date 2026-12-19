import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatEventWhen, formatLongDate, formatMonthYear } from "@/lib/format";
import { localize } from "@/lib/i18n-text";
import { markdownExcerpt } from "@/lib/markdown";
import { absoluteUrl, buildMetadata, churchJsonLd, siteOrigin } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ArrowLink, JsonLd, NotPublished, SectionIntro } from "@/modules/website/public-page";
import {
  getAnnouncements,
  getEditorial,
  getEvents,
  getNextService,
  getProfile,
  getServiceSlots,
  listSermons,
} from "@/modules/website/repository";
import { ServiceTimes, slotHours } from "@/modules/website/service-times";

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

const SECTION = "mx-auto max-w-6xl px-4 py-16 md:py-24";

function ContactLine({ icon, href, children }: { icon: IconName; href: string; children: string }) {
  return (
    <a
      href={href}
      rel="noopener noreferrer"
      className="flex min-h-11 items-center gap-3 rounded-md text-body font-medium text-neutral-900 hover:text-brand"
    >
      <Icon name={icon} className="size-5 text-accent" />
      <span className="break-all">{children}</span>
    </a>
  );
}

export default async function HomePage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("home")]);
  const [profile, slots, next, events, sermons, announcements] = await Promise.all([
    getProfile(church.slug, locale),
    getServiceSlots(church.slug, locale),
    getNextService(church.slug, locale, church.timeZone),
    getEvents(church.slug, locale),
    listSermons(church.slug, locale, { q: "", series: "", speaker: "", language: "", page: 1 }),
    getAnnouncements(church.slug, locale),
  ]);
  const editorial = getEditorial(church.slug);
  const text = (value: unknown) => localize(value, locale)?.text ?? null;

  const address = text(editorial?.location.address) ?? profile.address;
  const landmark = text(editorial?.location.landmark);
  const [visitLabel, appointmentLabel, watchLabel] = editorial?.hero.actions.map(text) ?? [];
  const latestSermon = sermons.items[0];
  const featuredEvent = events.current[0] ?? events.upcoming[0];
  const eventWhen = featuredEvent
    ? formatEventWhen(featuredEvent.startsAt, featuredEvent.endsAt, locale, church.timeZone)
    : null;
  const pastors = editorial
    ? {
        names: text(editorial.pastors.names),
        title: text(editorial.pastors.title),
        description: text(editorial.pastors.church_description),
      }
    : { names: profile.pastorName, title: profile.pastorTitle, description: profile.pastorMessage };
  const origin = siteOrigin(church);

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

      {announcements[0] && (
        <aside aria-label={t("announcement")} className="border-b border-neutral-200 bg-brand-soft">
          <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-3">
            <p className="flex items-center gap-2 text-body-sm font-semibold text-brand">
              <Icon name="megaphone" className="size-4" />
              {announcements[0].title}
            </p>
            {announcements[0].body && (
              <p className="text-body-sm text-neutral-700">{markdownExcerpt(announcements[0].body, 200)}</p>
            )}
          </div>
        </aside>
      )}

      {/* Hero and next service */}
      <section className="border-b border-neutral-200 bg-neutral-0">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 pb-14 md:pt-20 md:pb-20 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:items-center lg:gap-16 lg:pt-24 lg:pb-24">
          <div className="flex flex-col items-start gap-6">
            <span aria-hidden="true" className="h-0.5 w-12 bg-accent" />
            <p className="eyebrow text-accent">
              {text(editorial?.hero.eyebrow) ?? church.location?.[locale] ?? church.name}
            </p>
            <h1 className="font-serif text-display-sm font-semibold text-balance md:text-display lg:text-display-lg">
              {profile.welcomeHeadline ??
                t.rich("welcome", {
                  church: church.name,
                  name: (chunks) => <span className="md:whitespace-nowrap">{chunks}</span>,
                })}
            </h1>
            <p className="max-w-xl text-body-lg text-neutral-600">{profile.welcomeMessage ?? t("welcomeFallback")}</p>
            <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
              <Link href="/visit" className={buttonClasses("primary")}>
                {visitLabel ?? t("hero.visit")}
              </Link>
              <Link href="/contact" className={buttonClasses("secondary")}>
                {appointmentLabel ?? t("hero.appointment")}
              </Link>
              <Link href="/live" className={buttonClasses("ghost")}>
                <Icon name="play" className="size-4" />
                {watchLabel ?? t("hero.watch")}
              </Link>
            </div>
          </div>

          <Card role="region" aria-labelledby="next-service" className="flex flex-col gap-5 bg-neutral-50 p-6 md:p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 id="next-service" className="eyebrow flex items-center gap-2 text-neutral-700">
                <Icon name="clock" className="size-4 text-accent" />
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
                <p className="font-serif text-h1 font-semibold first-letter:uppercase">
                  <time dateTime={next.date}>{formatDayAndMonth(next.date, locale)}</time>
                </p>
                <ul className="flex flex-col divide-y divide-neutral-200 border-y border-neutral-200">
                  {next.slots.map((slot) => (
                    <li key={slot.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
                      <span className="text-body-lg font-semibold whitespace-nowrap tabular-nums">
                        {slotHours(slot, locale)}
                      </span>
                      {slot.label && <span className="text-body-sm text-neutral-600">{slot.label}</span>}
                    </li>
                  ))}
                </ul>
                {address && (
                  <p className="flex items-start gap-2 text-body-sm text-neutral-700">
                    <Icon name="pin" className="mt-0.5 size-4 text-accent" />
                    <span>
                      {address}
                      {landmark && <span className="block text-neutral-600">{landmark}</span>}
                    </span>
                  </p>
                )}
              </>
            ) : (
              <NotPublished>{t("nextService.empty")}</NotPublished>
            )}
          </Card>
        </div>

        {profile.hero && (
          <div className="mx-auto max-w-6xl px-4 pb-14 md:pb-20">
            <Image
              src={profile.hero.src}
              alt={profile.hero.alt}
              width={profile.hero.width ?? 1200}
              height={profile.hero.height ?? 675}
              priority
              sizes="(min-width: 1152px) 1120px, 100vw"
              className="aspect-[16/9] w-full rounded-lg object-cover"
            />
          </div>
        )}
      </section>

      {editorial && (
        <>
          {/* Vision */}
          <section aria-labelledby="vision" className="border-b border-neutral-200">
            <div className={`${SECTION} grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20`}>
              <SectionIntro
                id="vision"
                eyebrow={text(editorial.vision.eyebrow)}
                title={text(editorial.vision.headline) ?? ""}
              />
              <div className="flex flex-col gap-8">
                <p className="font-serif text-h2 text-neutral-900 md:text-h1 md:leading-10">
                  {text(editorial.vision.text)}
                </p>
                <div className="flex flex-col gap-3 border-t border-neutral-200 pt-6">
                  <p className="eyebrow text-neutral-600">{t("values")}</p>
                  <ul className="flex flex-wrap gap-x-8 gap-y-2">
                    {editorial.mission.values[locale].map((value) => (
                      <li key={value} className="flex items-center gap-3 font-serif text-h3 font-semibold first-letter:uppercase">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                        <span className="first-letter:uppercase">{value}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          {/* Mission pillars */}
          <section aria-labelledby="mission" className="border-b border-neutral-200 bg-neutral-0">
            <div className={`${SECTION} flex flex-col gap-12`}>
              <SectionIntro
                id="mission"
                eyebrow={text(editorial.mission.eyebrow)}
                title={text(editorial.mission.headline) ?? ""}
                intro={text(editorial.mission.intro)}
              />
              <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                {editorial.mission.pillars.map((pillar, index) => (
                  <li key={index} className="flex flex-col gap-3 border-t-2 border-neutral-900 pt-5">
                    <span aria-hidden="true" className="font-serif text-h2 font-semibold text-accent tabular-nums">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h3 className="font-serif text-h2 font-semibold">{text(pillar.title)}</h3>
                    <p className="text-body text-neutral-600">{text(pillar.text)}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </>
      )}

      {/* Pastors */}
      {pastors.names && (
        <section aria-labelledby="pastors" className="border-b border-neutral-200 bg-brand-soft">
          <div className={`${SECTION} grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20`}>
            <div className="flex flex-col gap-4">
              <span aria-hidden="true" className="h-0.5 w-12 bg-accent" />
              <p className="eyebrow text-accent">{pastors.title ?? t("pastors.eyebrow")}</p>
              <h2 id="pastors" className="font-serif text-display-sm font-semibold text-balance md:text-display">
                {pastors.names}
              </h2>
            </div>
            <div className="flex flex-col items-start gap-4">
              {pastors.description && <p className="text-body-lg text-neutral-700">{pastors.description}</p>}
              <ArrowLink href="/leadership">{t("pastors.link")}</ArrowLink>
            </div>
          </div>
        </section>
      )}

      {/* Departments */}
      {editorial && (
        <section aria-labelledby="departments" className="border-b border-neutral-200">
          <div className={`${SECTION} flex flex-col gap-10`}>
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <SectionIntro
                id="departments"
                title={text(editorial.departments.headline) ?? ""}
                intro={text(editorial.departments.intro)}
              />
              <ArrowLink href="/ministries" className="shrink-0">
                {t("departments.link")}
              </ArrowLink>
            </div>
            <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
              {editorial.departments.items.map((item, index) => (
                <li key={index} className="flex flex-col gap-1 border-t border-neutral-200 py-5">
                  <h3 className="text-h3 font-semibold">{text(item.name)}</h3>
                  <p className="text-body text-neutral-600">{text(item.text)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Latest message and current event */}
      <section className="border-b border-neutral-200 bg-neutral-0">
        <div className={`${SECTION} grid gap-6 lg:grid-cols-2 lg:gap-8`}>
          <Card role="region" aria-labelledby="latest-message" className="flex flex-col items-start gap-4 p-6 md:p-8">
            <h2 id="latest-message" className="eyebrow flex items-center gap-2 text-accent">
              <Icon name="audio" className="size-4" />
              {t("message.eyebrow")}
            </h2>
            {latestSermon ? (
              <>
                <p className="font-serif text-h1 font-semibold text-balance">{latestSermon.title}</p>
                <p className="text-body text-neutral-600">
                  {[
                    latestSermon.speaker,
                    latestSermon.preachedOn && formatLongDate(latestSermon.preachedOn, locale, "UTC"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className="mt-auto flex flex-wrap gap-x-6 pt-2">
                  <ArrowLink href={`/sermons/${latestSermon.slug}`}>{t("message.link")}</ArrowLink>
                  <ArrowLink href="/sermons" className="font-medium text-neutral-700">
                    {t("message.all")}
                  </ArrowLink>
                </div>
              </>
            ) : (
              <NotPublished>{t("message.empty")}</NotPublished>
            )}
          </Card>

          <Card role="region" aria-labelledby="current-event" className="flex flex-col items-start gap-4 p-6 md:p-8">
            <h2 id="current-event" className="eyebrow flex items-center gap-2 text-accent">
              <Icon name="calendar" className="size-4" />
              {events.current[0] ? t("event.current") : t("event.upcoming")}
            </h2>
            {featuredEvent && eventWhen ? (
              <>
                <p className="font-serif text-h1 font-semibold text-balance">{featuredEvent.title}</p>
                <p className="text-body font-medium text-neutral-900 first-letter:uppercase">
                  <time dateTime={featuredEvent.startsAt}>{eventWhen.date}</time>
                  {eventWhen.time && ` · ${eventWhen.time}`}
                </p>
                {featuredEvent.description && (
                  <p className="text-body text-neutral-600">{markdownExcerpt(featuredEvent.description, 180)}</p>
                )}
                <div className="mt-auto flex flex-wrap gap-x-6 pt-2">
                  <ArrowLink href={`/events/${featuredEvent.slug}`}>{t("event.link")}</ArrowLink>
                  <ArrowLink href="/events" className="font-medium text-neutral-700">
                    {t("event.all")}
                  </ArrowLink>
                </div>
              </>
            ) : (
              <NotPublished>{t("event.empty")}</NotPublished>
            )}
          </Card>
        </div>
      </section>

      {/* Magazine */}
      {editorial && (
        <section aria-labelledby="magazine" className="on-dark bg-neutral-900 text-white">
          <div className={`${SECTION} grid gap-10 lg:grid-cols-2 lg:gap-20`}>
            <div className="flex flex-col gap-4">
              <span aria-hidden="true" className="h-0.5 w-12 bg-white/60" />
              <p className="eyebrow text-white/80">{t("magazine.eyebrow")}</p>
              <h2 id="magazine" className="font-serif text-display font-semibold tracking-wide lg:text-display-lg">
                {editorial.magazine.name}
              </h2>
              <p className="max-w-xl text-body-lg text-white/85">{text(editorial.magazine.description)}</p>
            </div>
            <ol className="flex flex-col self-end">
              {editorial.magazine.issues.map((issue) => (
                <li key={issue.number} className="flex flex-col gap-1 border-t border-white/25 py-5 last:border-b">
                  <p className="eyebrow text-white/80">
                    {t("magazine.issue", { number: issue.number })} · {formatMonthYear(issue.date, locale)}
                  </p>
                  <p className="font-serif text-h2 font-semibold">{text(issue.title)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* Practical information */}
      <section aria-labelledby="practical" className="border-b border-neutral-200">
        <div className={`${SECTION} flex flex-col gap-10`}>
          <SectionIntro id="practical" eyebrow={t("practical.eyebrow")} title={t("practical.title")} />
          <div className="grid gap-6 md:grid-cols-3">
            <Card className="flex flex-col items-start gap-3 p-6">
              <h3 className="eyebrow text-neutral-600">{t("practical.address")}</h3>
              {address ? (
                <>
                  <p className="text-body-lg font-medium">{address}</p>
                  {landmark && <p className="text-body text-neutral-600">{landmark}</p>}
                  <ArrowLink
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                    external
                    className="mt-auto"
                  >
                    {t("practical.directions")}
                  </ArrowLink>
                </>
              ) : (
                <NotPublished>{t("practical.addressEmpty")}</NotPublished>
              )}
            </Card>
            <Card className="flex flex-col gap-3 p-6">
              <h3 className="eyebrow text-neutral-600">{t("practical.times")}</h3>
              <ServiceTimes slots={slots} locale={locale} emptyLabel={t("nextService.empty")} />
            </Card>
            <Card className="flex flex-col gap-1 p-6">
              <h3 className="eyebrow pb-2 text-neutral-600">{t("practical.contact")}</h3>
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
              {!profile.phone && !profile.whatsappUrl && !profile.email && (
                <NotPublished>{t("practical.contactEmpty")}</NotPublished>
              )}
            </Card>
          </div>
        </div>
      </section>

      {/* Closing call */}
      <section aria-labelledby="closing" className="on-dark bg-brand text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 md:flex-row md:items-end md:justify-between md:py-20">
          <div className="flex max-w-2xl flex-col gap-4">
            <span aria-hidden="true" className="h-0.5 w-12 bg-white/60" />
            {editorial ? (
              <>
                <p className="eyebrow text-white/85">{text(editorial.closing_call.eyebrow)}</p>
                <h2 id="closing" className="font-serif text-display-sm font-semibold text-balance md:text-display lg:text-display-lg">
                  {text(editorial.closing_call.headline)}
                </h2>
              </>
            ) : (
              <>
                <h2 id="closing" className="font-serif text-display-sm font-semibold text-balance md:text-display">
                  {t("closing.title")}
                </h2>
                <p className="text-body-lg text-white/90">{t("closing.body")}</p>
              </>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/visit" className={buttonClasses("inverse")}>
              {visitLabel ?? t("hero.visit")}
            </Link>
            <Link
              href="/contact"
              className={buttonClasses("ghost", "border border-white/70 text-white hover:bg-white/10 active:bg-white/10")}
            >
              {t("closing.contact")}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

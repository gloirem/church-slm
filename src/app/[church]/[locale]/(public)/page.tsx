import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/status-chip";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { EventList, SermonList } from "@/modules/website/content-lists";
import { ServiceTimes } from "@/modules/website/service-times";

function SectionHeading({ id, title, action }: { id: string; title: string; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 border-b border-neutral-200 pb-3">
      <div className="flex flex-col gap-2">
        <span aria-hidden="true" className="h-0.5 w-8 bg-accent" />
        <h2 id={id} className="font-serif text-h2 font-semibold">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}

function SeeAll({ href, label, context }: { href: string; label: string; context: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 shrink-0 items-center gap-1 rounded-md text-body-sm font-semibold text-brand hover:underline"
    >
      {label}
      <span className="sr-only"> – {context}</span>
      <Icon name="chevron" className="size-4" />
    </Link>
  );
}

function ExploreTile({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <span className="flex size-10 items-center justify-center rounded-md bg-brand-soft text-brand">
        <Icon name={icon} />
      </span>
      <h3 className="text-h3 font-semibold">{title}</h3>
      <div className="text-body-sm text-neutral-600">{children}</div>
    </Card>
  );
}

export default async function HomePage() {
  const [church, locale, t, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("home"),
    getTranslations("common"),
  ]);
  const { content } = church;
  const pending = <Badge>{t("explore.pending")}</Badge>;
  const exploreTiles = [
    isModuleEnabled(church, "academy") && (
      <ExploreTile key="academy" icon="cap" title={t("explore.academy")}>
        {pending}
      </ExploreTile>
    ),
    isModuleEnabled(church, "ministries") && (
      <ExploreTile key="ministries" icon="users" title={t("explore.ministries")}>
        {pending}
      </ExploreTile>
    ),
    content.branches.length > 0 && (
      <ExploreTile key="branches" icon="pin" title={t("explore.branches")}>
        <ul className="flex flex-col gap-1">
          {content.branches.map((branch) => (
            <li key={branch}>{branch}</li>
          ))}
        </ul>
      </ExploreTile>
    ),
  ].filter(Boolean);

  return (
    <>
      <section className="border-b border-neutral-200">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:py-20 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
          <div className="flex flex-col items-start gap-5">
            <span aria-hidden="true" className="h-0.5 w-12 bg-accent" />
            {church.location && <p className="eyebrow text-accent">{church.location[locale]}</p>}
            <h1 className="font-serif text-display-sm font-semibold text-balance md:text-display">
              {t.rich("welcome", {
                church: church.name,
                name: (chunks) => <span className="md:whitespace-nowrap">{chunks}</span>,
              })}
            </h1>
            <p className="max-w-xl text-body-lg text-neutral-600">
              {content.welcomeMessage?.[locale] ?? t("welcomeFallback")}
            </p>
            <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link href="/visit" className={buttonClasses("primary")}>
                {t("visitCta")}
              </Link>
              {content.liveUrl ? (
                <a href={content.liveUrl} className={buttonClasses("secondary")}>
                  {t("liveCta")}
                </a>
              ) : (
                <Link href="/sermons" className={buttonClasses("secondary")}>
                  {t("sermonsCta")}
                </Link>
              )}
            </div>
          </div>

          <Card className="p-5 md:p-6" role="region" aria-labelledby="service-times">
            <h2 id="service-times" className="eyebrow mb-3 flex items-center gap-2 text-neutral-700">
              <Icon name="clock" className="size-4 text-accent" />
              {t("serviceTimes.title")}
            </h2>
            <ServiceTimes times={content.serviceTimes} locale={locale} emptyLabel={t("serviceTimes.empty")} />
          </Card>
        </div>
      </section>

      {content.pastorWord && (
        <section aria-labelledby="pastor-word" className="border-b border-neutral-200 bg-neutral-0">
          <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-12 md:py-16">
            <h2 id="pastor-word" className="eyebrow text-accent">
              {t("pastorWord.title")}
            </h2>
            <p className="font-serif text-h2 text-neutral-900">{content.pastorWord.intro[locale]}</p>
            <p className="text-body-sm text-neutral-600">
              <span className="font-semibold text-neutral-900">{content.pastorWord.name}</span>
              {" · "}
              {content.pastorWord.title[locale]}
            </p>
            <Link
              href="/about"
              className="flex min-h-11 items-center gap-1 self-start rounded-md text-body-sm font-semibold text-brand hover:underline"
            >
              {t("pastorWord.readMore")}
              <Icon name="chevron" className="size-4" />
            </Link>
          </div>
        </section>
      )}

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 md:py-16 lg:grid-cols-2 lg:gap-16">
        <section aria-labelledby="events" className="flex flex-col gap-4">
          <SectionHeading
            id="events"
            title={t("events.title")}
            action={<SeeAll href="/events" label={common("seeAll")} context={t("events.title")} />}
          />
          <EventList
            events={content.events}
            locale={locale}
            timeZone={church.timeZone}
            emptyLabel={t("events.empty")}
          />
        </section>

        <section aria-labelledby="sermons" className="flex flex-col gap-4">
          <SectionHeading
            id="sermons"
            title={t("sermons.title")}
            action={<SeeAll href="/sermons" label={common("seeAll")} context={t("sermons.title")} />}
          />
          <SermonList
            sermons={content.sermons}
            locale={locale}
            formatLabels={{
              audio: t("sermons.formats.audio"),
              video: t("sermons.formats.video"),
              text: t("sermons.formats.text"),
            }}
            emptyLabel={t("sermons.empty")}
          />
        </section>
      </div>

      {isModuleEnabled(church, "bibleReading") && content.readingCampaign && (
        <section aria-labelledby="reading" className="mx-auto max-w-6xl px-4 pb-12 md:pb-16">
          <Card className="flex flex-col gap-4 bg-brand-soft p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <h2 id="reading" className="eyebrow text-brand">
                {t("reading.title")}
              </h2>
              <p className="font-serif text-h2 font-semibold">{content.readingCampaign.name[locale]}</p>
            </div>
            <Link href="/sign-in" className={buttonClasses("primary")}>
              {t("reading.join")}
            </Link>
          </Card>
        </section>
      )}

      {exploreTiles.length > 0 && (
        <section aria-labelledby="explore" className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-12 md:pb-16">
          <SectionHeading id="explore" title={t("explore.title")} />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-4">{exploreTiles}</div>
        </section>
      )}

      <section aria-labelledby="closing" className="on-dark bg-brand text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-12 md:flex-row md:items-center md:justify-between md:py-16">
          <div className="flex max-w-xl flex-col gap-2">
            <h2 id="closing" className="font-serif text-h1 font-semibold">
              {t("closing.title")}
            </h2>
            <p className="text-body-lg text-white/90">{t("closing.body")}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/contact" className={buttonClasses("inverse")}>
              {t("closing.contact")}
            </Link>
            <Link
              href="/visit"
              className={buttonClasses("ghost", "border border-white/70 text-white hover:bg-white/10 active:bg-white/10")}
            >
              {t("visitCta")}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";
import { formatEventWhen } from "@/lib/format";
import { markdownExcerpt } from "@/lib/markdown";
import { absoluteUrl, buildMetadata, eventJsonLd, siteOrigin } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { JsonLd, Prose, PublicPage, TranslationNotice } from "@/modules/website/public-page";
import { getEvent, getSiteIndex } from "@/modules/website/repository";
import { ShareLinks } from "@/modules/website/share-links";

type Props = PageProps<"/[church]/[locale]/events/[slug]">;

const NONE = "__none__";

/**
 * A slug that was not prerendered is rendered in full on its first request
 * (no empty shell first): the header and menus need the real URL.
 */
export const instant = false;

export async function generateStaticParams({ params }: { params: { church: string } }) {
  const { events } = await getSiteIndex(params.church);
  return events.length > 0 ? events.slice(-50).map((event) => ({ slug: event.slug })) : [{ slug: NONE }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, church, locale] = await Promise.all([params, getCurrentChurch(), getCurrentLocale()]);
  const event = await getEvent(church.slug, locale, slug);
  if (!event) return {};
  const when = formatEventWhen(event, locale, church.timeZone);
  return buildMetadata({
    church,
    locale,
    path: `/events/${event.slug}`,
    title: event.title,
    description: markdownExcerpt(event.description) ?? when.date,
    image: event.image?.src,
  });
}

export default async function EventPage({ params }: Props) {
  const [{ slug }, church, locale, t, site] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.events"),
    getTranslations("site"),
  ]);
  const event = await getEvent(church.slug, locale, slug);
  if (!event) notFound();

  const url = absoluteUrl(siteOrigin(church), locale, `/events/${event.slug}`);
  const when = formatEventWhen(event, locale, church.timeZone);
  const facts = [
    { icon: "calendar", label: t("when"), value: when.date },
    when.time && { icon: "clock", label: t("time"), value: when.time },
    event.venue && { icon: "pin", label: t("where"), value: event.venue },
  ].filter((fact) => !!fact) as { icon: "calendar" | "clock" | "pin"; label: string; value: string }[];

  return (
    <PublicPage band="events" width="wide" title={event.title} eyebrow={t("single")}>
      <JsonLd
        data={eventJsonLd({
          name: event.title,
          url,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          description: markdownExcerpt(event.description, 300),
          venue: event.venue,
          organizer: church.name,
        })}
      />
      {!event.translated && <TranslationNotice>{site("translationNotice")}</TranslationNotice>}

      <dl className="grid gap-x-8 gap-y-5 rounded-lg border border-neutral-200 bg-neutral-0 p-6 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
        {facts.map((fact) => (
          <div key={fact.label} className="flex flex-col gap-1">
            <dt className="eyebrow flex items-center gap-2 text-neutral-600">
              <Icon name={fact.icon} className="size-4 text-accent" />
              {fact.label}
            </dt>
            <dd className="text-body-lg font-semibold first-letter:uppercase">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {event.image ? (
        <div className="grid gap-10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
          <Prose markdown={event.description} />
          <Image
            src={event.image.src}
            alt={event.image.alt}
            width={event.image.width ?? 600}
            height={event.image.height ?? 750}
            sizes="(min-width: 1152px) 470px, (min-width: 768px) 40vw, 100vw"
            className="w-full max-w-md self-start rounded-lg shadow-elev-3 md:sticky md:top-28 md:order-last"
          />
        </div>
      ) : (
        <Prose markdown={event.description} />
      )}

      {event.registrationOpen && (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-brand-soft p-6">
          <p className="text-body font-medium text-neutral-900">{t("registration")}</p>
          <Link href={`/events/${event.slug}/register`} className={buttonClasses("primary")}>
            {t("registrationAction")}
          </Link>
        </div>
      )}

      <ShareLinks
        url={url}
        title={event.title}
        labels={{
          title: site("share.title"),
          whatsapp: site("share.whatsapp"),
          facebook: site("share.facebook"),
          email: site("share.email"),
        }}
      />
      <Link href="/events" className="flex min-h-11 items-center gap-1 self-start text-body font-semibold text-link hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        {t("back")}
      </Link>
    </PublicPage>
  );
}

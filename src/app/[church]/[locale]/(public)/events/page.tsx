import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { EventCard } from "@/modules/website/cards";
import { NotPublished, PublicPage } from "@/modules/website/public-page";
import { getEvents } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";
import type { EventItem } from "@/modules/website/types";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.events")]);
  return routeMetadata("/events", { title: t("title"), description: t("intro", { church: church.name }) });
}

export default async function EventsPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.events")]);
  const events = await getEvents(church.slug, locale);
  const group = (id: string, title: string, items: EventItem[], badge?: string) =>
    items.length > 0 && (
      <section aria-labelledby={id} className="flex flex-col gap-6">
        <h2 id={id} className="font-poster text-display-sm text-accent uppercase">
          {title}
        </h2>
        <ul className="flex flex-col gap-4">
          {items.map((event) => (
            <li key={event.id} className="grid">
              <EventCard event={event} locale={locale} timeZone={church.timeZone} badge={badge} />
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <PublicPage band="events" width="wide" title={t("title")} intro={t("intro", { church: church.name })}>
      {group("current", t("current"), events.current, t("current"))}
      {group("upcoming", t("upcoming"), events.upcoming)}
      {events.current.length + events.upcoming.length === 0 && <NotPublished>{t("empty")}</NotPublished>}
      {group("past", t("past"), events.past.slice(0, 12))}
    </PublicPage>
  );
}

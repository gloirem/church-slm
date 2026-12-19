import type { Locale } from "@/i18n/config";
import { formatLongDate, formatTime } from "@/lib/format";
import type { EventSummary, SermonFormat, SermonSummary } from "@/lib/tenant/types";
import { NotPublished } from "./public-page";

export function EventList({
  events,
  locale,
  timeZone,
  emptyLabel,
}: {
  events: EventSummary[];
  locale: Locale;
  timeZone: string;
  emptyLabel: string;
}) {
  if (events.length === 0) return <NotPublished>{emptyLabel}</NotPublished>;

  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {events.map((event) => (
        <li key={event.id} className="flex flex-col gap-1 py-3">
          <time dateTime={event.startsAt} className="text-body-sm font-medium text-accent first-letter:uppercase">
            {formatLongDate(event.startsAt, locale, timeZone)} · {formatTime(event.startsAt, locale, timeZone)}
          </time>
          <span className="text-body font-semibold">{event.title[locale]}</span>
        </li>
      ))}
    </ul>
  );
}

export function SermonList({
  sermons,
  locale,
  formatLabels,
  emptyLabel,
}: {
  sermons: SermonSummary[];
  locale: Locale;
  formatLabels: Record<SermonFormat, string>;
  emptyLabel: string;
}) {
  if (sermons.length === 0) return <NotPublished>{emptyLabel}</NotPublished>;

  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {sermons.map((sermon) => (
        <li key={sermon.id} className="flex flex-col gap-1 py-3">
          <span className="text-body font-semibold">{sermon.title[locale]}</span>
          <span className="text-body-sm text-neutral-600">
            {sermon.speaker} · {sermon.formats.map((format) => formatLabels[format]).join(" · ")}
          </span>
        </li>
      ))}
    </ul>
  );
}

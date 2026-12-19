import Image from "next/image";
import type { Locale } from "@/i18n/config";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDateBlock, formatEventWhen, formatLongDate } from "@/lib/format";
import { markdownExcerpt } from "@/lib/markdown";
import type { EventItem, MediaImage, PageItem, SermonItem } from "./types";

/** The title's link covers the whole card; the focus ring is drawn around the card. */
const CARD_LINK =
  "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--focus-ring,var(--brand-primary))]";
const CARD =
  "group relative flex overflow-hidden rounded-lg border border-neutral-200 bg-neutral-0 transition-colors hover:border-neutral-400";

export interface SermonCardLabels {
  video: string;
  audio: string;
  languages: Record<SermonItem["language"], string>;
}

/** A message: its picture (or the church's colours) with a play mark, then title and speaker. */
export function SermonCard({ sermon, locale, labels }: { sermon: SermonItem; locale: Locale; labels: SermonCardLabels }) {
  return (
    <article className={cn(CARD, "flex-col")}>
      <div className="on-photo relative isolate aspect-[16/9] w-full overflow-hidden bg-ink">
        {sermon.thumbnail ? (
          <Image
            src={sermon.thumbnail.src}
            alt=""
            fill
            sizes="(min-width: 1152px) 360px, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="photo-fallback absolute inset-0" />
        )}
        <div className="scrim-text absolute inset-x-0 bottom-0 h-24" />
        <span className="absolute bottom-4 left-4 flex size-12 items-center justify-center rounded-full bg-brand text-white shadow-elev-2">
          <Icon name={sermon.videoUrl || !sermon.audioUrl ? "play" : "audio"} className="size-5" />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        {sermon.series && <p className="eyebrow text-accent">{sermon.series.title}</p>}
        <h3 className="font-poster text-h2 leading-tight">
          <Link href={`/sermons/${sermon.slug}`} className={CARD_LINK}>
            {sermon.title}
          </Link>
        </h3>
        <p className="text-body-sm text-neutral-600">
          {[sermon.speaker, sermon.preachedOn && formatLongDate(sermon.preachedOn, locale, "UTC")]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-auto flex flex-wrap gap-2 pt-2">
          {sermon.videoUrl && <Badge icon="play">{labels.video}</Badge>}
          {sermon.audioUrl && <Badge icon="audio">{labels.audio}</Badge>}
          {sermon.language !== locale && <Badge icon="globe">{labels.languages[sermon.language]}</Badge>}
        </p>
      </div>
    </article>
  );
}

/** The day an event starts, as a block: a large numeral over the short month. */
export function DateBlock({ iso, locale, timeZone, className }: { iso: string; locale: Locale; timeZone: string; className?: string }) {
  const { day, month } = formatDateBlock(iso, locale, timeZone);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex w-18 shrink-0 flex-col items-center justify-center self-stretch bg-brand px-2 py-3 text-white md:w-24",
        className,
      )}
    >
      <span className="font-poster text-display leading-none tabular-nums md:text-display-lg md:leading-none">{day}</span>
      <span className="eyebrow mt-1">{month.replace(".", "")}</span>
    </span>
  );
}

export function EventCard({
  event,
  locale,
  timeZone,
  badge,
}: {
  event: EventItem;
  locale: Locale;
  timeZone: string;
  badge?: string;
}) {
  const when = formatEventWhen(event, locale, timeZone);
  return (
    <article className={CARD}>
      <DateBlock iso={event.startsAt} locale={locale} timeZone={timeZone} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-5 md:p-6">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm font-semibold text-accent">
          <time dateTime={event.startsAt} className="first-letter:uppercase">
            {when.date}
            {when.time && ` · ${when.time}`}
          </time>
          {badge && <Badge tone="brand">{badge}</Badge>}
        </p>
        <h3 className="font-poster text-h1 leading-tight">
          <Link href={`/events/${event.slug}`} className={CARD_LINK}>
            {event.title}
          </Link>
        </h3>
        {event.venue && <p className="text-body-sm text-neutral-600">{event.venue}</p>}
        {event.description && (
          <p className="line-clamp-2 text-body text-neutral-600">{markdownExcerpt(event.description, 140)}</p>
        )}
      </div>
      {event.image && (
        <Image
          src={event.image.src}
          alt=""
          width={event.image.width ?? 600}
          height={event.image.height ?? 750}
          sizes="(min-width: 640px) 176px, 0px"
          className="hidden w-36 shrink-0 object-cover object-top transition-transform duration-500 group-hover:scale-105 sm:block md:w-44"
        />
      )}
    </article>
  );
}

export function ArticleCard({ article, locale, timeZone }: { article: PageItem; locale: Locale; timeZone: string }) {
  return (
    <article className={cn(CARD, "flex-col gap-2 p-6")}>
      {article.publishedAt && (
        <time dateTime={article.publishedAt} className="text-body-sm font-semibold text-accent first-letter:uppercase">
          {formatLongDate(article.publishedAt, locale, timeZone)}
        </time>
      )}
      <h3 className="font-poster text-h1 leading-tight">
        <Link href={`/news/${article.slug}`} className={CARD_LINK}>
          {article.title}
        </Link>
      </h3>
      {(article.excerpt ?? article.body) && (
        <p className="text-body text-neutral-600">{article.excerpt ?? markdownExcerpt(article.body, 160)}</p>
      )}
    </article>
  );
}

/**
 * A department (ministry) as a photograph with its name over it. The whole
 * tile is a link when the church published a page for it. Without a photo the
 * tile draws the church's colours and its number instead.
 */
export function DepartmentCard({
  name,
  text,
  kind,
  href,
  image,
  number,
  meta,
  className,
  sizes = "(min-width: 1024px) 25vw, 50vw",
}: {
  name: string;
  text: string | null;
  kind: string | null;
  href: string | null;
  image: MediaImage | null;
  number: number;
  /** When the department meets. */
  meta?: string | null;
  className?: string;
  sizes?: string;
}) {
  return (
    <article className={cn("on-photo group relative isolate flex h-full min-h-64 items-end overflow-hidden rounded-lg bg-ink", className)}>
      {image ? (
        <Image
          src={image.src}
          alt={image.alt}
          fill
          sizes={sizes}
          className="-z-10 object-cover object-[center_30%] transition-transform duration-700 group-hover:scale-105"
        />
      ) : (
        <div aria-hidden="true" className="photo-fallback absolute inset-0 -z-10 flex items-start justify-end p-5">
          <span className="font-poster text-poster text-white/20 tabular-nums">{String(number).padStart(2, "0")}</span>
        </div>
      )}
      <div className="scrim-text flex w-full flex-col gap-1.5 p-4 pt-14 md:p-6 md:pt-14">
        {kind && <p className="eyebrow text-accent">{kind}</p>}
        <h3 className="font-poster text-h2 leading-tight md:text-h1 md:leading-tight">
          {href ? (
            <Link href={href} className={CARD_LINK}>
              {name}
            </Link>
          ) : (
            name
          )}
        </h3>
        {text && <p className="line-clamp-3 text-body-sm text-white/90">{text}</p>}
        {meta && (
          <p className="flex items-start gap-1.5 pt-1 text-body-sm font-medium text-white">
            <Icon name="clock" className="mt-0.5 size-4 shrink-0 text-accent" />
            {meta}
          </p>
        )}
        <span
          aria-hidden="true"
          className="mt-2 h-0.5 w-8 bg-accent transition-[width] duration-300 group-hover:w-16 group-focus-within:w-16"
        />
      </div>
    </article>
  );
}

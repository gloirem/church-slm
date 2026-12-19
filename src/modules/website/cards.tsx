import Image from "next/image";
import type { Locale } from "@/i18n/config";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatEventWhen, formatLongDate } from "@/lib/format";
import { markdownExcerpt } from "@/lib/markdown";
import type { EventItem, PageItem, SermonItem } from "./types";

const CARD_LINK =
  "after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand";
const CARD = "relative flex gap-4 rounded-lg border border-neutral-200 bg-neutral-0 p-5 transition-colors hover:border-neutral-400";

export interface SermonCardLabels {
  video: string;
  audio: string;
  languages: Record<SermonItem["language"], string>;
}

export function SermonCard({ sermon, locale, labels }: { sermon: SermonItem; locale: Locale; labels: SermonCardLabels }) {
  return (
    <article className={CARD}>
      {sermon.thumbnail && (
        <Image
          src={sermon.thumbnail.src}
          alt=""
          width={96}
          height={96}
          sizes="96px"
          className="size-20 shrink-0 rounded-md object-cover sm:size-24"
        />
      )}
      <div className="flex min-w-0 flex-col gap-2">
        {sermon.series && <p className="eyebrow text-accent">{sermon.series.title}</p>}
        <h3 className="font-serif text-h3 font-semibold text-balance">
          <Link href={`/sermons/${sermon.slug}`} className={CARD_LINK}>
            {sermon.title}
          </Link>
        </h3>
        <p className="text-body-sm text-neutral-600">
          {[sermon.speaker, sermon.preachedOn && formatLongDate(sermon.preachedOn, locale, "UTC")]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-auto flex flex-wrap gap-2 pt-1">
          {sermon.videoUrl && <Badge icon="play">{labels.video}</Badge>}
          {sermon.audioUrl && <Badge icon="audio">{labels.audio}</Badge>}
          {sermon.language !== locale && <Badge icon="globe">{labels.languages[sermon.language]}</Badge>}
        </p>
      </div>
    </article>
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
  const when = formatEventWhen(event.startsAt, event.endsAt, locale, timeZone);
  return (
    <article className={`${CARD} flex-col gap-2`}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm font-semibold text-accent">
        <time dateTime={event.startsAt} className="first-letter:uppercase">
          {when.date}
          {when.time && ` · ${when.time}`}
        </time>
        {badge && <Badge tone="brand">{badge}</Badge>}
      </p>
      <h3 className="font-serif text-h2 font-semibold text-balance">
        <Link href={`/events/${event.slug}`} className={CARD_LINK}>
          {event.title}
        </Link>
      </h3>
      {event.venue && <p className="text-body-sm text-neutral-600">{event.venue}</p>}
      {event.description && <p className="text-body text-neutral-600">{markdownExcerpt(event.description, 140)}</p>}
    </article>
  );
}

export function ArticleCard({ article, locale, timeZone }: { article: PageItem; locale: Locale; timeZone: string }) {
  return (
    <article className={`${CARD} flex-col gap-2`}>
      {article.publishedAt && (
        <time dateTime={article.publishedAt} className="text-body-sm font-semibold text-accent first-letter:uppercase">
          {formatLongDate(article.publishedAt, locale, timeZone)}
        </time>
      )}
      <h3 className="font-serif text-h2 font-semibold text-balance">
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

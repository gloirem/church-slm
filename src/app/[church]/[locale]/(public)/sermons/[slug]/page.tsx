import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { markdownExcerpt } from "@/lib/markdown";
import { absoluteUrl, buildMetadata, siteOrigin, videoJsonLd } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { JsonLd, NotPublished, Prose, PublicPage, TranslationNotice } from "@/modules/website/public-page";
import { getSermon, getSiteIndex } from "@/modules/website/repository";
import { ShareLinks } from "@/modules/website/share-links";
import { videoSource } from "@/modules/website/video";
import { VideoPlayer } from "@/modules/website/video-player";

type Props = PageProps<"/[church]/[locale]/sermons/[slug]">;

/** Cache Components needs one value to validate the route: a placeholder stands in while nothing is published. */
const NONE = "__none__";

/**
 * A slug that was not prerendered is rendered in full on its first request
 * (no empty shell first): the header and menus need the real URL.
 */
export const instant = false;

export async function generateStaticParams({ params }: { params: { church: string } }) {
  const { sermons } = await getSiteIndex(params.church);
  return sermons.length > 0 ? sermons.slice(0, 50).map((sermon) => ({ slug: sermon.slug })) : [{ slug: NONE }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, church, locale] = await Promise.all([params, getCurrentChurch(), getCurrentLocale()]);
  const sermon = await getSermon(church.slug, locale, slug);
  if (!sermon) return {};
  const video = sermon.videoUrl ? videoSource(sermon.videoUrl) : null;
  return buildMetadata({
    church,
    locale,
    path: `/sermons/${sermon.slug}`,
    title: sermon.title,
    description: markdownExcerpt(sermon.description) ?? sermon.speaker,
    image: sermon.thumbnail?.src ?? (video?.kind === "youtube" ? video.posterUrl : null),
    type: "article",
    publishedTime: sermon.preachedOn,
  });
}

export default async function SermonPage({ params }: Props) {
  const [{ slug }, church, locale, t, site] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.sermons"),
    getTranslations("site"),
  ]);
  const sermon = await getSermon(church.slug, locale, slug);
  if (!sermon) notFound();

  const url = absoluteUrl(siteOrigin(church), locale, `/sermons/${sermon.slug}`);
  const video = sermon.videoUrl ? videoSource(sermon.videoUrl) : null;
  const byline = [sermon.speaker, sermon.preachedOn && formatLongDate(sermon.preachedOn, locale, "UTC")]
    .filter(Boolean)
    .join(" · ");

  return (
    <PublicPage band="sermons" image={sermon.thumbnail} position="object-[70%_20%]" title={sermon.title} intro={byline} eyebrow={sermon.series?.title ?? t("single")}>
      <JsonLd
        data={videoJsonLd({
          name: sermon.title,
          url,
          videoUrl: sermon.videoUrl,
          uploadDate: sermon.preachedOn,
          thumbnailUrl: sermon.thumbnail?.src ?? (video?.kind === "youtube" ? video.posterUrl : null),
          description: markdownExcerpt(sermon.description, 300),
        })}
      />
      {!sermon.translated && <TranslationNotice>{site("translationNotice")}</TranslationNotice>}

      {(sermon.language !== locale || sermon.scriptureRefs.length > 0) && (
        <div className="flex flex-col gap-3">
          {sermon.scriptureRefs.length > 0 && (
            <>
              <h2 className="eyebrow text-neutral-600">{t("scripture")}</h2>
              <ul className="flex flex-wrap gap-2">
                {sermon.scriptureRefs.map((reference) => (
                  <li key={reference} className="rounded-md bg-brand-soft px-3 py-1.5 font-serif text-body-lg text-link">
                    {reference}
                  </li>
                ))}
              </ul>
            </>
          )}
          {sermon.language !== locale && (
            <p>
              <Badge icon="globe">{t("preachedIn", { language: t(`languages.${sermon.language}`) })}</Badge>
            </p>
          )}
        </div>
      )}

      {video && video.kind !== "link" && (
        <VideoPlayer source={video} title={sermon.title} labels={{ load: t("video.load"), hint: t("video.hint") }} />
      )}
      {video?.kind === "link" && (
        <a href={video.url} rel="noopener noreferrer" className={buttonClasses("secondary", "self-start")}>
          <Icon name="external" className="size-4" />
          {t("video.open")}
        </a>
      )}

      {sermon.audioUrl && (
        <section aria-labelledby="audio" className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-5">
          <h2 id="audio" className="eyebrow flex items-center gap-2 text-neutral-700">
            <Icon name="audio" className="size-4 text-accent" />
            {t("audio.title")}
          </h2>
          <audio controls preload="none" src={sermon.audioUrl} className="w-full" />
          <p className="text-body-sm text-neutral-600">{t("audio.hint")}</p>
        </section>
      )}

      {!sermon.videoUrl && !sermon.audioUrl && <NotPublished>{t("noRecording")}</NotPublished>}

      <Prose markdown={sermon.description} />

      <ShareLinks
        url={url}
        title={sermon.title}
        labels={{
          title: site("share.title"),
          whatsapp: site("share.whatsapp"),
          facebook: site("share.facebook"),
          email: site("share.email"),
        }}
      />
      <Link href="/sermons" className="flex min-h-11 items-center gap-1 self-start text-body font-semibold text-link hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        {t("back")}
      </Link>
    </PublicPage>
  );
}

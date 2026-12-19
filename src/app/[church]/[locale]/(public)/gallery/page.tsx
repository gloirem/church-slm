import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NotPublished, PublicPage } from "@/modules/website/public-page";
import { getImages, getSections } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.gallery")]);
  const intro = localize((await getSections(church.slug)).gallery?.intro, locale)?.text;
  return routeMetadata("/gallery", { title: t("title"), description: intro ?? t("intro", { church: church.name }) });
}

/** Photo albums published by the church. Only the first photo is loaded eagerly; the rest load as the visitor scrolls. */
export default async function GalleryPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("pages.gallery")]);
  const { gallery } = await getSections(church.slug);
  const text = (value: unknown) => localize(value, locale)?.text ?? null;
  const images = await getImages(church.slug, locale, gallery?.albums.flatMap((album) => album.photos.map((photo) => photo.image)) ?? []);
  const albums = (gallery?.albums ?? [])
    .map((album) => ({ ...album, photos: album.photos.filter((photo) => images[photo.image]) }))
    .filter((album) => album.photos.length > 0);
  const firstPhoto = albums[0]?.photos[0]?.image;

  return (
    <PublicPage
      width="wide"
      eyebrow={t("title")}
      title={text(gallery?.headline) ?? t("title")}
      intro={text(gallery?.intro) ?? t("intro", { church: church.name })}
    >
      {albums.length === 0 && <NotPublished>{t("empty")}</NotPublished>}
      {albums.map((album) => (
        <section key={album.id} aria-labelledby={`album-${album.id}`} className="flex flex-col gap-5">
          <div className="flex flex-col gap-1 border-t border-neutral-200 pt-8">
            <h2 id={`album-${album.id}`} className="font-serif text-h1 font-semibold">
              {text(album.title)}
            </h2>
            <p className="text-body-sm text-neutral-600">
              {[text(album.subtitle), t("count", { count: album.photos.length })].filter(Boolean).join(" · ")}
            </p>
          </div>
          <ul className="columns-1 gap-4 sm:columns-2 lg:columns-3">
            {album.photos.map((photo) => {
              const image = images[photo.image];
              return (
                <li key={photo.image} className="mb-4 break-inside-avoid">
                  <figure className="overflow-hidden rounded-lg border border-neutral-200 bg-neutral-0">
                    <Image
                      src={image.src}
                      alt={image.alt}
                      width={image.width ?? 960}
                      height={image.height ?? 640}
                      preload={photo.image === firstPhoto}
                      sizes="(min-width: 1152px) 360px, (min-width: 640px) 50vw, 100vw"
                      className="h-auto w-full"
                    />
                    {text(photo.caption) && (
                      <figcaption className="px-4 py-3 text-body-sm text-neutral-700">{text(photo.caption)}</figcaption>
                    )}
                  </figure>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </PublicPage>
  );
}

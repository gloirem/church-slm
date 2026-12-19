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
      band="gallery"
      width="wide"
      eyebrow={t("title")}
      title={text(gallery?.headline) ?? t("title")}
      intro={text(gallery?.intro) ?? t("intro", { church: church.name })}
    >
      {albums.length === 0 && <NotPublished>{t("empty")}</NotPublished>}
      {albums.map((album) => (
        <section key={album.id} aria-labelledby={`album-${album.id}`} className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 id={`album-${album.id}`} className="font-poster text-display-sm text-accent uppercase md:text-display">
              {text(album.title)}
            </h2>
            <p className="text-body-sm text-neutral-600">
              {[text(album.subtitle), t("count", { count: album.photos.length })].filter(Boolean).join(" · ")}
            </p>
          </div>
          {/*
            Mosaic of justified rows: every photo keeps its own proportions, a row is as tall as the
            others and the photos of a row share its width. No script: flex-grow does the fitting.
          */}
          <ul className="flex flex-wrap gap-2 [--row:11rem] md:gap-3 md:[--row:19rem]">
            {album.photos.map((photo) => {
              const image = images[photo.image];
              // Panoramas are held to 2.4:1 so that one photo never takes a whole row by itself on a phone.
              const ratio = Math.min((image.width ?? 3) / (image.height ?? 2), 2.4);
              return (
                <li
                  key={photo.image}
                  className="h-(--row)"
                  style={{ flexGrow: ratio, flexBasis: `calc(var(--row) * ${ratio})`, maxWidth: `calc(var(--row) * ${ratio * 1.3})` }}
                >
                  <figure className="on-photo group relative isolate flex h-full items-end overflow-hidden rounded-lg bg-ink">
                    <Image
                      src={image.src}
                      alt={image.alt}
                      fill
                      preload={photo.image === firstPhoto}
                      sizes={ratio > 1.2 ? "(min-width: 1152px) 560px, 100vw" : "(min-width: 1152px) 320px, 50vw"}
                      className="-z-10 object-cover object-[center_35%] transition-transform duration-700 group-hover:scale-105"
                    />
                    {text(photo.caption) && (
                      <figcaption className="scrim-text w-full p-3 pt-14 text-body-sm font-medium text-white md:p-4 md:pt-14">
                        {text(photo.caption)}
                      </figcaption>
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

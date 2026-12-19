import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";
import { renderMarkdown } from "@/lib/markdown";
import { serializeJsonLd } from "@/lib/seo";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getHeaderImage } from "./appearance";
import type { MediaImage } from "./types";

/**
 * A photograph filling its positioned parent, under a scrim. Without a
 * photograph the church's colours are drawn instead: never an empty frame.
 * Decorative by default; pass `describe` where the photograph is content.
 */
export function Backdrop({
  image,
  scrim,
  priority = false,
  describe = false,
  settle = false,
  sizes = "100vw",
  position = "object-center",
  frame,
}: {
  image: MediaImage | null;
  scrim: string;
  priority?: boolean;
  describe?: boolean;
  settle?: boolean;
  sizes?: string;
  position?: string;
  /** Extra classes of the photograph itself, e.g. to let it fill only part of the frame on phones. */
  frame?: string;
}) {
  return (
    <div aria-hidden={describe && image ? undefined : true} className="absolute inset-0 -z-10 overflow-hidden bg-ink">
      {image ? (
        <Image
          src={image.src}
          alt={describe ? image.alt : ""}
          fill
          sizes={sizes}
          preload={priority}
          fetchPriority={priority ? "high" : undefined}
          className={cn("object-cover", position, frame, settle && "hero-settle")}
        />
      ) : (
        <div className="photo-fallback absolute inset-0" />
      )}
      <div className={cn("absolute inset-0", scrim)} />
    </div>
  );
}

/**
 * Shared frame of the public content pages: a photograph band carrying the
 * title, then the content. `band` names the route whose photograph the church
 * chose (the "appearance" section); `image` overrides it (a department's own
 * photo, for instance).
 */
export async function PublicPage({
  title,
  intro,
  eyebrow,
  width = "narrow",
  band = null,
  image,
  position,
  children,
}: {
  title: string;
  intro?: string | null;
  eyebrow?: ReactNode;
  width?: "narrow" | "wide";
  band?: string | null;
  image?: MediaImage | null;
  position?: string;
  children: ReactNode;
}) {
  const [church, locale] = await Promise.all([getCurrentChurch(), getCurrentLocale()]);
  const photo = image ?? (await getHeaderImage(church.slug, locale, band));
  const frame = width === "wide" ? "max-w-6xl" : "max-w-3xl";
  return (
    <>
      <header className="on-photo relative isolate flex min-h-[23rem] items-end md:min-h-[28rem]">
        <Backdrop image={photo} scrim="scrim-band" priority position={position ?? "object-[center_30%]"} />
        <div className={cn("mx-auto flex w-full flex-col gap-4 px-5 pt-32 pb-10 md:pb-14", frame)}>
          {eyebrow && <div className="eyebrow rise-in text-accent">{eyebrow}</div>}
          <h1 className="font-poster rise-in max-w-4xl text-title [--rise:1]">{title}</h1>
          {intro && <p className="rise-in max-w-2xl text-body-lg text-white/90 [--rise:2]">{intro}</p>}
        </div>
      </header>
      <div className={cn("mx-auto flex w-full flex-col gap-10 px-5 py-12 md:gap-12 md:py-20", frame)}>{children}</div>
    </>
  );
}

/** Neutral line shown while a section has no published content. */
export function NotPublished({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-neutral-400 px-4 py-4 text-body text-neutral-600">
      {children}
    </p>
  );
}

/** One line telling the reader that the text is shown in the other language. */
export function TranslationNotice({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-body-sm text-neutral-600">
      <Icon name="info" className="mt-0.5 size-4" />
      {children}
    </p>
  );
}

/** Editor-written Markdown, rendered and sanitised on the server. */
export function Prose({ markdown, className }: { markdown: string | null; className?: string }) {
  const html = renderMarkdown(markdown);
  if (!html) return null;
  return <div className={cn("prose-church", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function JsonLd({ data }: { data: Record<string, unknown> | null }) {
  if (!data) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}

/** Text link with a chevron; external links open in the same tab unless `external`. */
export function ArrowLink({
  href,
  children,
  external = false,
  className,
}: {
  href: string;
  children: ReactNode;
  external?: boolean;
  className?: string;
}) {
  const classes = cn(
    "group inline-flex min-h-11 items-center gap-1.5 rounded-md text-body font-semibold text-link underline-offset-4 hover:underline",
    className,
  );
  const content = (
    <>
      {children}
      <Icon name="chevron" className="size-4 transition-transform group-hover:translate-x-0.5" />
    </>
  );
  return external ? (
    <a href={href} className={classes} rel="noopener noreferrer">
      {content}
    </a>
  ) : (
    <Link href={href} className={classes}>
      {content}
    </Link>
  );
}

/**
 * Section opener of the homepage: a short kicker, then the headline set as a
 * poster line. `accent` colours the headline (dark sections); on light
 * sections it stays ink.
 */
export function SectionIntro({
  id,
  eyebrow,
  title,
  intro,
  accent = false,
  className,
}: {
  id: string;
  eyebrow?: string | null;
  title: string;
  intro?: string | null;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex max-w-2xl flex-col gap-4", className)}>
      {eyebrow && <p className="eyebrow text-neutral-600">{eyebrow}</p>}
      <h2 id={id} className={cn("font-poster text-title uppercase", accent ? "text-accent" : "text-neutral-900")}>
        {title}
      </h2>
      {intro && <p className="text-body-lg text-neutral-600">{intro}</p>}
    </div>
  );
}

/** Previous / next links for URL-driven lists. */
export function Pagination({
  page,
  pageCount,
  hrefFor,
  labels,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
  labels: { nav: string; previous: string; next: string; status: string };
}) {
  if (pageCount <= 1) return null;
  const link = "inline-flex min-h-11 items-center gap-1 rounded-md px-3 text-body-sm font-semibold text-link hover:bg-brand-soft";
  return (
    <nav aria-label={labels.nav} className="flex items-center justify-between gap-4 border-t border-neutral-200 pt-4">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} rel="prev" className={link}>
          <Icon name="chevron" className="size-4 rotate-180" />
          {labels.previous}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-body-sm text-neutral-600">{labels.status}</p>
      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} rel="next" className={link}>
          {labels.next}
          <Icon name="chevron" className="size-4" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

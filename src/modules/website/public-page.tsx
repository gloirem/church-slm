import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";
import { renderMarkdown } from "@/lib/markdown";
import { serializeJsonLd } from "@/lib/seo";

/** Shared frame for the public content pages: quiet header, then the content. */
export function PublicPage({
  title,
  intro,
  eyebrow,
  width = "narrow",
  children,
}: {
  title: string;
  intro?: string | null;
  eyebrow?: ReactNode;
  width?: "narrow" | "wide";
  children: ReactNode;
}) {
  const frame = width === "wide" ? "max-w-6xl" : "max-w-3xl";
  return (
    <>
      <header className="border-b border-neutral-200 bg-neutral-0">
        <div className={cn("mx-auto flex w-full flex-col gap-4 px-4 py-12 md:py-16", frame)}>
          <span aria-hidden="true" className="h-0.5 w-12 bg-accent" />
          {eyebrow && <p className="eyebrow text-accent">{eyebrow}</p>}
          <h1 className="max-w-3xl font-serif text-display-sm font-semibold text-balance md:text-display">{title}</h1>
          {intro && <p className="max-w-2xl text-body-lg text-neutral-600">{intro}</p>}
        </div>
      </header>
      <div className={cn("mx-auto flex w-full flex-col gap-10 px-4 py-12 md:py-16", frame)}>{children}</div>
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
    "inline-flex min-h-11 items-center gap-1 rounded-md text-body font-semibold text-brand hover:underline",
    className,
  );
  const content = (
    <>
      {children}
      <Icon name="chevron" className="size-4" />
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

/** Section opener used across the homepage: accent rule, eyebrow, serif title. */
export function SectionIntro({
  id,
  eyebrow,
  title,
  intro,
  tone = "light",
  className,
}: {
  id: string;
  eyebrow?: string | null;
  title: string;
  intro?: string | null;
  tone?: "light" | "dark";
  className?: string;
}) {
  const dark = tone === "dark";
  return (
    <div className={cn("flex max-w-2xl flex-col gap-4", className)}>
      <span aria-hidden="true" className={cn("h-0.5 w-12", dark ? "bg-white/60" : "bg-accent")} />
      {eyebrow && <p className={cn("eyebrow", dark ? "text-white/80" : "text-accent")}>{eyebrow}</p>}
      <h2 id={id} className="font-serif text-display-sm font-semibold text-balance md:text-display">
        {title}
      </h2>
      {intro && <p className={cn("text-body-lg", dark ? "text-white/85" : "text-neutral-600")}>{intro}</p>}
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
  const link = "inline-flex min-h-11 items-center gap-1 rounded-md px-3 text-body-sm font-semibold text-brand hover:bg-brand-soft";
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

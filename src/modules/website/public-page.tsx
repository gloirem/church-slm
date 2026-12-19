import type { ReactNode } from "react";

/** Shared frame for the public content pages. */
export function PublicPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-12 md:py-16">
      <header className="flex flex-col gap-3">
        <span aria-hidden="true" className="h-0.5 w-12 bg-accent" />
        <h1 className="font-serif text-display-sm font-semibold md:text-display">{title}</h1>
        <p className="text-body-lg text-neutral-600">{intro}</p>
      </header>
      {children}
    </div>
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

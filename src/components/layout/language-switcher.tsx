"use client";

import { Fragment } from "react";
import { LOCALES, type Locale } from "@/i18n/config";
import { Link, useAppPath } from "@/i18n/navigation";

/** Text control "FR | EN" (no flags) that keeps the visitor on the same page. */
export function LanguageSwitcher({ label, names }: { label: string; names: Record<Locale, string> }) {
  const { locale: current, path } = useAppPath();

  return (
    <nav aria-label={label} className="flex items-center text-body-sm font-semibold">
      {LOCALES.map((locale, index) => (
        <Fragment key={locale}>
          {index > 0 && (
            <span aria-hidden="true" className="text-neutral-400">
              |
            </span>
          )}
          <Link
            href={path}
            locale={locale}
            hrefLang={locale}
            lang={locale}
            aria-label={`${locale.toUpperCase()} – ${names[locale]}`}
            aria-current={locale === current ? "true" : undefined}
            className="flex min-h-11 min-w-9 items-center justify-center rounded-md px-1.5 text-neutral-600 hover:text-neutral-900 aria-[current]:text-brand aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-4"
          >
            {locale.toUpperCase()}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}

"use client";

import { Fragment } from "react";
import { LOCALES, type Locale } from "@/i18n/config";
import { Link, useAppPath } from "@/i18n/navigation";

/** One year. The proxy reads this cookie when a visitor arrives without a language in the URL. */
function rememberLocale(locale: Locale) {
  document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; samesite=lax`;
}

/** Text control "FR | EN" (no flags) that keeps the visitor on the same page and remembers the choice. */
export function LanguageSwitcher({ label, names }: { label: string; names: Record<Locale, string> }) {
  const { locale: current, path } = useAppPath();

  return (
    <nav aria-label={label} className="flex items-center text-body-sm font-semibold">
      {LOCALES.map((locale, index) => (
        <Fragment key={locale}>
          {index > 0 && (
            <span aria-hidden="true" className="opacity-40">
              |
            </span>
          )}
          <Link
            href={path}
            locale={locale}
            hrefLang={locale}
            lang={locale}
            onClick={() => rememberLocale(locale)}
            aria-label={`${locale.toUpperCase()} – ${names[locale]}`}
            aria-current={locale === current ? "true" : undefined}
            className="flex min-h-11 min-w-9 items-center justify-center rounded-md px-1.5 opacity-75 hover:opacity-100 aria-[current]:text-link aria-[current]:opacity-100 aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-4"
          >
            {locale.toUpperCase()}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}

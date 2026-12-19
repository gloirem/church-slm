"use client";

import { useId, useState, type ReactNode } from "react";
import { LOCALES, type Locale } from "@/i18n/config";

/**
 * French / English tabs of an editor. Both panels stay in the form, so
 * switching language never loses what was typed in the other one.
 */
export function LocaleTabs({
  label,
  names,
  panels,
}: {
  label: string;
  names: Record<Locale, string>;
  panels: Record<Locale, ReactNode>;
}) {
  const id = useId();
  const [active, setActive] = useState<Locale>("fr");

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-neutral-200">
        {LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            role="tab"
            id={`${id}-tab-${locale}`}
            aria-selected={active === locale}
            aria-controls={`${id}-panel-${locale}`}
            onClick={() => setActive(locale)}
            className="-mb-px flex min-h-11 items-center border-b-2 border-transparent px-4 text-body-sm font-semibold text-neutral-600 hover:text-neutral-900 aria-selected:border-brand aria-selected:text-brand"
          >
            {names[locale]}
          </button>
        ))}
      </div>
      {LOCALES.map((locale) => (
        <div
          key={locale}
          role="tabpanel"
          id={`${id}-panel-${locale}`}
          aria-labelledby={`${id}-tab-${locale}`}
          lang={locale}
          hidden={active !== locale}
          className="flex flex-col gap-5"
        >
          {panels[locale]}
        </div>
      ))}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";
import { helpKeyFor } from "./routes";

export interface PageHelp {
  title: string;
  purpose: string;
  steps: string[];
  tip?: string;
}

export interface HelpLabels {
  button: string;
  title: string;
  steps: string;
  tip: string;
  tour: string;
  close: string;
  more: string;
  support: string;
}

/** Starts the guided tour again (listened to by GuidedTour). */
export const TOUR_EVENT = "cos:tour";

/**
 * "? Aide" in the top bar: a panel that says, in plain words, what the page you
 * are on is for and how to use it.
 */
export function HelpPanel({ pages, labels, supportEmail }: { pages: Record<string, PageHelp>; labels: HelpLabels; supportEmail?: string }) {
  const [open, setOpen] = useState(false);
  const { path } = useAppPath();
  const closeButton = useRef<HTMLButtonElement>(null);
  const help = pages[helpKeyFor(path)] ?? pages.general;

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        data-tour="help"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex min-h-11 items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-0 px-3 text-body-sm font-semibold text-neutral-800 hover:border-brand/40 hover:text-brand"
      >
        <span aria-hidden className="flex size-5 items-center justify-center rounded-full bg-brand text-caption font-bold text-white">?</span>
        <span className="hidden sm:inline">{labels.button}</span>
      </button>
      {open && help && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={labels.title}>
          <button type="button" aria-label={labels.close} className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-full max-w-md flex-col gap-5 overflow-y-auto bg-neutral-0 p-6 shadow-elev-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-caption font-semibold uppercase tracking-wide text-brand">{labels.title}</p>
                <h2 className="mt-1 font-display text-h2 font-bold text-neutral-900">{help.title}</h2>
              </div>
              <button ref={closeButton} type="button" onClick={() => setOpen(false)} aria-label={labels.close} className="flex size-11 items-center justify-center rounded-full hover:bg-neutral-100">
                <Icon name="close" className="size-5" />
              </button>
            </div>
            <p className="text-body-lg text-neutral-800">{help.purpose}</p>
            <section>
              <h3 className="text-body font-semibold text-neutral-900">{labels.steps}</h3>
              <ol className="mt-3 flex flex-col gap-3">
                {help.steps.map((step, index) => (
                  <li key={step} className="flex gap-3 text-body text-neutral-800">
                    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-body-sm font-bold text-brand">{index + 1}</span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>
            </section>
            {help.tip && (
              <section className="rounded-2xl bg-warning-soft p-4">
                <h3 className="flex items-center gap-2 text-body-sm font-semibold text-warning-ink"><Icon name="info" className="size-4" />{labels.tip}</h3>
                <p className="mt-1 text-body-sm text-warning-ink">{help.tip}</p>
              </section>
            )}
            <div className="mt-auto flex flex-col gap-3 border-t border-neutral-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  window.dispatchEvent(new Event(TOUR_EVENT));
                }}
                className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-brand/40 px-4 text-body-sm font-semibold text-brand hover:bg-brand-soft"
              >
                <Icon name="play" className="size-4" />
                {labels.tour}
              </button>
              <p className="text-body-sm text-neutral-600">{labels.more}</p>
              {supportEmail && (
                <p className="text-body-sm text-neutral-600">
                  {labels.support}{" "}
                  <a href={`mailto:${supportEmail}`} className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">{supportEmail}</a>
                </p>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

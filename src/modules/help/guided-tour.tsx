"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { TOUR_EVENT } from "./help-panel";

export interface TourStep {
  target: string;
  title: string;
  body: string;
}
export interface TourLabels {
  next: string;
  back: string;
  done: string;
  skip: string;
  count: string;
}

const DONE_KEY = "cos-tour-done-v1";

function visible(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

/** The first visible element marked data-tour="name" (the menu is a sidebar on computers, a bottom bar on phones). */
function findTarget(name: string): HTMLElement | null {
  const all = [...document.querySelectorAll(`[data-tour~="${name}"]`)];
  return (all.find(visible) as HTMLElement | undefined) ?? null;
}

/**
 * A short first-visit tour: a few cards pointing at the menu, the search, the
 * help button and the home page. Shown once per device; "Revoir la visite"
 * in the help panel starts it again.
 */
export function GuidedTour({ steps, labels }: { steps: TourStep[]; labels: TourLabels }) {
  const [index, setIndex] = useState<number | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);

  const finish = useCallback(() => {
    setIndex(null);
    try {
      window.localStorage.setItem(DONE_KEY, "1");
    } catch {
      /* storage unavailable: the tour may show again, nothing worse */
    }
  }, []);

  useEffect(() => {
    const start = () => setIndex(0);
    window.addEventListener(TOUR_EVENT, start);
    let first: number | undefined;
    try {
      // An interview sheet has no menu to show: the tour waits for another page.
      if (!window.localStorage.getItem(DONE_KEY) && !/\/care\/appointments\/[0-9a-f-]{36}$/i.test(window.location.pathname)) first = window.setTimeout(start, 900);
    } catch {
      /* no storage: no automatic tour */
    }
    return () => {
      window.removeEventListener(TOUR_EVENT, start);
      if (first) window.clearTimeout(first);
    };
  }, []);

  useEffect(() => {
    if (index === null) return;
    const place = () => {
      const target = findTarget(steps[index].target);
      if (target) target.scrollIntoView({ block: "nearest" });
      setBox(target ? target.getBoundingClientRect() : null);
    };
    const timer = window.setTimeout(place, 0);
    window.addEventListener("resize", place);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", place);
      window.removeEventListener("keydown", onKey);
    };
  }, [index, steps, finish]);

  if (index === null) return null;
  const step = steps[index];
  const last = index === steps.length - 1;

  // Card below the target, else above, else beside it (the tall menu), else centred.
  const card = { width: 340, height: 230 };
  const clampLeft = (left: number) => Math.min(Math.max(12, left), window.innerWidth - card.width - 12);
  const clampTop = (top: number) => Math.min(Math.max(12, top), window.innerHeight - card.height - 12);
  let cardStyle: React.CSSProperties = { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  if (box) {
    if (box.bottom + card.height + 12 < window.innerHeight) cardStyle = { top: box.bottom + 12, left: clampLeft(box.left) };
    else if (box.top - card.height - 12 > 0) cardStyle = { top: box.top - card.height - 12, left: clampLeft(box.left) };
    else if (box.right + card.width + 16 < window.innerWidth) cardStyle = { top: clampTop(box.top + 24), left: box.right + 16 };
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={step.title}>
      {box ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-2xl ring-4 ring-brand/40 transition-all"
          style={{ top: box.top - 6, left: box.left - 6, width: box.width + 12, height: box.height + 12, boxShadow: "0 0 0 9999px rgb(15 23 42 / 0.55)" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-ink/60" />
      )}
      <div className="absolute w-[min(340px,calc(100vw-24px))] rounded-2xl bg-neutral-0 p-5 shadow-elev-3" style={cardStyle}>
        <p className="text-caption font-semibold text-brand">{labels.count.replace("{n}", String(index + 1)).replace("{total}", String(steps.length))}</p>
        <h2 className="mt-1 text-h3 font-bold text-neutral-900">{step.title}</h2>
        <p className="mt-2 text-body text-neutral-700">{step.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={finish} className="min-h-11 px-2 text-body-sm font-semibold text-neutral-500 hover:text-neutral-800">
            {labels.skip}
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <button type="button" onClick={() => setIndex(index - 1)} className="min-h-11 rounded-full border border-neutral-200 px-4 text-body-sm font-semibold text-neutral-800">
                {labels.back}
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => (last ? finish() : setIndex(index + 1))}
              className="flex min-h-11 items-center gap-1 rounded-full bg-brand px-4 text-body-sm font-semibold text-white hover:bg-brand-hover"
            >
              {last ? labels.done : labels.next}
              {!last && <Icon name="chevron" className="size-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

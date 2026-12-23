"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";

export interface PaletteItem {
  label: string;
  href: string;
  icon: IconName;
  kind: "page" | "action";
}

/** Accent-free, lower-case text so "evenement" finds "Événements". */
function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Quick search, opened from the top bar or with Ctrl/⌘ + K: type a few letters,
 * arrows to move, Enter to go. Only navigates; every page still checks what the
 * person may see and do.
 */
export function CommandPalette({
  items,
  labels,
}: {
  items: PaletteItem[];
  labels: { button: string; placeholder: string; pages: string; actions: string; empty: string; hint: string; close: string };
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { locale } = useAppPath();

  const results = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return items.filter((item) => words.every((word) => fold(item.label).includes(word)));
  }, [items, query]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  const go = useCallback(
    (item: PaletteItem) => {
      close();
      router.push(localizePath(locale, item.href));
    },
    [close, locale, router],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const onListKey = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") close();
    else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(results.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      go(results[active]);
    }
  };

  const groups = (["action", "page"] as const).map((kind) => ({ kind, rows: results.filter((item) => item.kind === kind) })).filter((group) => group.rows.length > 0);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-tour="search"
        className="palette-trigger flex min-h-11 items-center gap-2 rounded-full px-3 text-body-sm text-neutral-500 md:min-w-64 md:px-4"
        aria-haspopup="dialog"
      >
        <Icon name="search" className="size-4.5" />
        <span className="hidden md:inline">{labels.button}</span>
        <kbd className="ml-auto hidden rounded-md bg-neutral-0 px-1.5 py-0.5 text-caption font-semibold text-neutral-500 shadow-elev-1 md:inline">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[12vh]" role="dialog" aria-modal="true" aria-label={labels.button} onKeyDown={onListKey}>
          <button type="button" aria-label={labels.close} className="palette-backdrop absolute inset-0" onClick={close} />
          <div className="palette relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-[24px]">
            <div className="flex items-center gap-3 border-b border-neutral-100 px-5">
              <Icon name="search" className="size-5 text-neutral-400" />
              <input
                ref={input}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                placeholder={labels.placeholder}
                aria-label={labels.placeholder}
                className="min-h-16 flex-1 border-0 bg-transparent text-body-lg text-neutral-900 outline-none placeholder:text-neutral-400"
              />
              <kbd className="rounded-md bg-neutral-100 px-2 py-0.5 text-caption font-semibold text-neutral-500">Esc</kbd>
            </div>
            <div className="overflow-y-auto p-2">
              {groups.length === 0 && <p className="px-4 py-8 text-center text-body-sm text-neutral-500">{labels.empty}</p>}
              {groups.map((group) => (
                <div key={group.kind} className="flex flex-col py-1">
                  <p className="eyebrow px-3 pt-2 pb-1.5 text-neutral-400">{group.kind === "action" ? labels.actions : labels.pages}</p>
                  {group.rows.map((item) => {
                    const index = results.indexOf(item);
                    return (
                      <button
                        key={`${item.kind}-${item.href}`}
                        type="button"
                        onMouseEnter={() => setActive(index)}
                        onClick={() => go(item)}
                        data-active={index === active || undefined}
                        className="palette-row flex min-h-12 items-center gap-3 rounded-[14px] px-3 text-left text-body text-neutral-800"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                          <Icon name={item.icon} className="size-4.5" />
                        </span>
                        <span className="flex-1 truncate font-medium">{item.label}</span>
                        {index === active && <Icon name="chevron" className="size-4 rotate-90 text-neutral-400" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="border-t border-neutral-100 px-5 py-2.5 text-caption text-neutral-500">{labels.hint}</p>
          </div>
        </div>
      )}
    </>
  );
}

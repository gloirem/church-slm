"use client";

import { useEffect, useState } from "react";
import { Link, useAppPath } from "@/i18n/navigation";
import { Icon } from "@/components/ui/icon";

export interface MenuItem {
  href: string;
  label: string;
}

const ITEM =
  "font-poster flex min-h-14 items-center justify-between gap-4 border-b border-white/10 py-2 text-display-sm text-white aria-[current]:text-accent";

/** Menu button and full-screen menu of the public site under 1024 px. */
export function MobileMenu({
  items,
  openLabel,
  closeLabel,
  navLabel,
}: {
  items: MenuItem[];
  openLabel: string;
  closeLabel: string;
  navLabel: string;
}) {
  const { path: pathname } = useAppPath();
  // Remembering the path the menu was opened on closes it after navigation.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenedOn(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? closeLabel : openLabel}
        onClick={() => setOpenedOn(open ? null : pathname)}
        className="relative z-50 flex size-11 items-center justify-center rounded-full border border-white/30 text-white hover:bg-white/10"
      >
        <Icon name={open ? "close" : "menu"} className="size-5" />
      </button>
      {open && (
        <nav
          id="mobile-menu"
          aria-label={navLabel}
          className="rise-in fixed inset-0 z-40 flex h-dvh flex-col overflow-y-auto bg-ink px-5 pt-24 pb-10 [animation-duration:0.25s] [--rise:-1]"
        >
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={`${item.href}-${item.label}`}>
                {item.href.startsWith("/") ? (
                  <Link
                    href={item.href}
                    aria-current={pathname === item.href ? "page" : undefined}
                    onClick={() => setOpenedOn(null)}
                    className={ITEM}
                  >
                    {item.label}
                    <Icon name="chevron" className="size-5 shrink-0 text-white/50" />
                  </Link>
                ) : (
                  <a href={item.href} rel="noopener noreferrer" className={ITEM}>
                    {item.label}
                    <Icon name="external" className="size-5 shrink-0 text-white/50" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

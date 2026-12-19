"use client";

import { useState } from "react";
import { Link, useAppPath } from "@/i18n/navigation";
import { Icon } from "@/components/ui/icon";

export interface MenuItem {
  href: string;
  label: string;
}

const ITEM =
  "flex min-h-12 items-center justify-between text-body font-medium text-neutral-900 aria-[current]:text-brand";

/** Menu button and panel for the public site under 1024 px. */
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

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? closeLabel : openLabel}
        onClick={() => setOpenedOn(open ? null : pathname)}
        className="flex size-11 items-center justify-center rounded-md text-neutral-900 hover:bg-neutral-100"
      >
        <Icon name={open ? "close" : "menu"} className="size-6" />
      </button>
      {open && (
        <nav
          id="mobile-menu"
          aria-label={navLabel}
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-neutral-200 bg-neutral-0 px-4 py-2 shadow-elev-2"
        >
          <ul className="mx-auto flex max-w-6xl flex-col">
            {items.map((item) => (
              <li key={`${item.href}-${item.label}`} className="border-b border-neutral-100 last:border-0">
                {item.href.startsWith("/") ? (
                  <Link
                    href={item.href}
                    aria-current={pathname === item.href ? "page" : undefined}
                    onClick={() => setOpenedOn(null)}
                    className={ITEM}
                  >
                    {item.label}
                    <Icon name="chevron" className="size-4 text-neutral-500" />
                  </Link>
                ) : (
                  <a href={item.href} rel="noopener noreferrer" className={ITEM}>
                    {item.label}
                    <Icon name="external" className="size-4 text-neutral-500" />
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

"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";

/**
 * Workspace navigation between 768 and 1023 px: a menu button in the top bar
 * that opens the sidebar as an overlay drawer (doc 03, section 4).
 */
export function AdminDrawer({
  openLabel,
  closeLabel,
  children,
}: {
  openLabel: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const { path } = useAppPath();
  // Remembering the path the drawer was opened on closes it after navigation.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === path;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpenedOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="hidden md:block lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="admin-drawer"
        aria-label={openLabel}
        onClick={() => setOpenedOn(path)}
        className="flex size-11 items-center justify-center rounded-md text-neutral-900 hover:bg-neutral-100"
      >
        <Icon name="menu" className="size-6" />
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex">
          <div
            id="admin-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={openLabel}
            className="relative z-10 flex w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto border-r border-neutral-200 bg-neutral-0 px-3 py-4 shadow-elev-3"
          >
            <button
              type="button"
              autoFocus
              aria-label={closeLabel}
              onClick={() => setOpenedOn(null)}
              className="flex size-11 items-center justify-center self-end rounded-md text-neutral-900 hover:bg-neutral-100"
            >
              <Icon name="close" className="size-6" />
            </button>
            {children}
          </div>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setOpenedOn(null)}
            className="absolute inset-0 cursor-default bg-neutral-900/40"
          />
        </div>
      )}
    </div>
  );
}

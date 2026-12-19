"use client";

import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Link, useAppPath } from "@/i18n/navigation";

/** Pages that already are the visit action, or where a fixed bar would cover a form's button. */
const HIDDEN_ON = ["/visit", "/contact"];

/** Sticky "Visit us" action of the public site on phones and tablets (doc 03, section 4). */
export function StickyVisit({ label }: { label: string }) {
  const { path } = useAppPath();
  if (HIDDEN_ON.includes(path)) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-neutral-0 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-elev-2 lg:hidden">
      <Link href="/visit" className={buttonClasses("primary", "w-full")}>
        <Icon name="pin" />
        {label}
      </Link>
    </div>
  );
}

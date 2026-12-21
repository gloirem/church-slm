"use client";

import { Icon, type IconName } from "@/components/ui/icon";
import { useLinkStatus } from "next/link";
import { Link, useAppPath } from "@/i18n/navigation";

/** Workspace navigation item that marks itself as the current page. */
export function NavLink({
  href,
  label,
  icon,
  layout,
  exact = false,
  exclude = [],
}: {
  href: string;
  label: string;
  icon: IconName;
  /** "tab": icon above a short label (bottom navigation). "row": sidebar and drawer. "chip": section tabs. */
  layout: "tab" | "row" | "chip";
  /** Active only on this exact path, not on the pages below it. */
  exact?: boolean;
  /** Deeper menu entries of their own (e.g. /app/care/appointments under /app/care): they win. */
  exclude?: string[];
}) {
  const { path: pathname } = useAppPath();
  const inside = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  const active = href === "/app" || exact ? pathname === href : inside(href) && !exclude.some(inside);

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        layout === "chip"
          ? "flex min-h-11 items-center gap-2 rounded-full border border-neutral-200 bg-neutral-0 px-4 text-body-sm font-medium whitespace-nowrap text-neutral-700 hover:bg-neutral-100 aria-[current]:border-brand aria-[current]:bg-brand aria-[current]:font-semibold aria-[current]:text-white"
          : layout === "tab"
          ? "flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-caption font-medium text-neutral-600 aria-[current]:font-semibold aria-[current]:text-link"
          : "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-body-sm font-medium text-neutral-700 hover:bg-neutral-100 aria-[current]:bg-brand-soft aria-[current]:font-semibold aria-[current]:text-link"
      }
    >
      <LinkIcon icon={icon} size={layout === "chip" ? "size-4" : "size-5"} />
      <span className={layout === "tab" ? "text-center" : undefined}>{label}</span>
    </Link>
  );
}

/** The item's icon, turning into a spinner from the click until the page opens. Same size, so nothing moves. */
function LinkIcon({ icon, size }: { icon: IconName; size: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden="true" className={`${size} inline-flex items-center justify-center`}>
      <span className="size-[80%] animate-spin rounded-full border-2 border-current border-r-transparent" />
    </span>
  ) : (
    <Icon name={icon} className={size} />
  );
}

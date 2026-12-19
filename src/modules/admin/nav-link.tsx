"use client";

import { Icon, type IconName } from "@/components/ui/icon";
import { Link, useAppPath } from "@/i18n/navigation";

/** Workspace navigation item that marks itself as the current page. */
export function NavLink({
  href,
  label,
  icon,
  layout,
}: {
  href: string;
  label: string;
  icon: IconName;
  /** "tab": icon above a short label. "rail": the same from 768 px, a row from 1024 px. */
  layout: "tab" | "rail";
}) {
  const { path: pathname } = useAppPath();
  const active = href === "/app" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        layout === "tab"
          ? "flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-caption font-medium text-neutral-600 aria-[current]:font-semibold aria-[current]:text-brand"
          : "flex min-h-11 flex-col items-center gap-1 rounded-md px-2 py-2 text-caption font-medium text-neutral-700 hover:bg-neutral-100 aria-[current]:bg-brand-soft aria-[current]:font-semibold aria-[current]:text-brand lg:flex-row lg:gap-3 lg:px-3 lg:text-body-sm"
      }
    >
      <Icon name={icon} />
      <span className="text-center">{label}</span>
    </Link>
  );
}

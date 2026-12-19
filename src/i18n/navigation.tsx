"use client";

import NextLink from "next/link";
import { useParams, usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { localizePath, parseAppPath } from "@/lib/routing";
import type { Locale } from "./config";

/** Current locale and locale-free application path, e.g. `{ locale: "fr", path: "/about" }`. */
export function useAppPath(): { locale: Locale; path: string } {
  const pathname = usePathname();
  const { church } = useParams<{ church?: string }>();
  return parseAppPath(pathname, church);
}

interface LinkProps extends Omit<ComponentProps<typeof NextLink>, "href"> {
  /** Application path without locale, e.g. "/about". */
  href: string;
  /** Target language; defaults to the current one. */
  locale?: Locale;
}

/** Internal link that adds the locale prefix. */
export function Link({ href, locale, ...props }: LinkProps) {
  const current = useAppPath().locale;
  return <NextLink href={localizePath(locale ?? current, href)} {...props} />;
}

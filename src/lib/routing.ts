import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/config";

export interface LocalizedPath {
  locale: Locale | null;
  /** Path without the locale prefix, always starting with "/". */
  rest: string;
}

export function splitLocale(pathname: string): LocalizedPath {
  const [, first = "", ...others] = pathname.split("/");
  if (isLocale(first)) {
    return { locale: first, rest: `/${others.join("/")}` };
  }
  return { locale: null, rest: pathname.startsWith("/") ? pathname : `/${pathname}` };
}

/** Public URL of an application path: `("en", "/about")` → `/en/about`. */
export function localizePath(locale: Locale, path: string): string {
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/**
 * Normalises a pathname to the application path. The proxy serves `/fr/about`
 * from the internal route `/{church}/fr/about`, so the server-rendered value
 * may carry the church slug while the browser value never does.
 */
export function parseAppPath(pathname: string, churchSlug: string | undefined): { locale: Locale; path: string } {
  const prefix = `/${churchSlug}`;
  const visible =
    churchSlug && (pathname === prefix || pathname.startsWith(`${prefix}/`))
      ? pathname.slice(prefix.length) || "/"
      : pathname;
  const { locale, rest } = splitLocale(visible);
  return { locale: locale ?? DEFAULT_LOCALE, path: rest.length > 1 ? rest.replace(/\/$/, "") : "/" };
}

/** True for the staff area (`/app` and everything below it). */
export function isAdminPath(path: string): boolean {
  return path === "/app" || path.startsWith("/app/");
}

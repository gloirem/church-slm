import { notFound } from "next/navigation";
import { church as churchParam, locale as localeParam } from "next/root-params";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/config";
import { getChurch } from "./churches";
import type { Church } from "./types";

/** Church of the current request, set by the proxy from the host. */
export async function getCurrentChurch(): Promise<Church> {
  return getChurch(await churchParam()) ?? notFound();
}

export async function getCurrentLocale(): Promise<Locale> {
  const locale = await localeParam();
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
}

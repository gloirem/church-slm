import { getRequestConfig } from "next-intl/server";
import { church as churchParam, locale as localeParam } from "next/root-params";
import { getChurch } from "@/lib/tenant/churches";
import { DEFAULT_LOCALE, isLocale } from "./config";

export default getRequestConfig(async ({ locale: override }) => {
  const requested = override ?? (await localeParam());
  const locale = isLocale(requested) ? requested : DEFAULT_LOCALE;
  const church = getChurch(await churchParam());

  return {
    locale,
    timeZone: church?.timeZone,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});

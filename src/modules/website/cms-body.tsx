import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { Prose, TranslationNotice } from "./public-page";
import { getPage } from "./repository";

/** Text a church has published in the CMS for a built-in page (slug = route name); nothing otherwise. */
export async function CmsBody({ church, locale, slug }: { church: string; locale: Locale; slug: string }) {
  const page = await getPage(church, locale, slug);
  if (!page?.body) return null;
  const t = await getTranslations("site");

  return (
    <section className="flex flex-col gap-4">
      {!page.translated && <TranslationNotice>{t("translationNotice")}</TranslationNotice>}
      <Prose markdown={page.body} />
    </section>
  );
}

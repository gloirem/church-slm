import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { SermonList } from "@/modules/website/content-lists";
import { PublicPage } from "@/modules/website/public-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.sermons");
  return { title: t("title") };
}

export default async function SermonsPage() {
  const [church, locale, t, formats] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.sermons"),
    getTranslations("home.sermons.formats"),
  ]);

  return (
    <PublicPage title={t("title")} intro={t("intro", { church: church.name })}>
      <SermonList
        sermons={church.content.sermons}
        locale={locale}
        formatLabels={{ audio: formats("audio"), video: formats("video"), text: formats("text") }}
        emptyLabel={t("empty")}
      />
    </PublicPage>
  );
}

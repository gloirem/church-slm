import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { EventList } from "@/modules/website/content-lists";
import { PublicPage } from "@/modules/website/public-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.events");
  return { title: t("title") };
}

export default async function EventsPage() {
  const [church, locale, t] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.events"),
  ]);

  return (
    <PublicPage title={t("title")} intro={t("intro", { church: church.name })}>
      <EventList
        events={church.content.events}
        locale={locale}
        timeZone={church.timeZone}
        emptyLabel={t("empty")}
      />
    </PublicPage>
  );
}

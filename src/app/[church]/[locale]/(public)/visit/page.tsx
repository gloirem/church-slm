import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NotPublished, PublicPage } from "@/modules/website/public-page";
import { ServiceTimes } from "@/modules/website/service-times";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.visit");
  return { title: t("title") };
}

export default async function VisitPage() {
  const [church, locale, t, home] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.visit"),
    getTranslations("home.serviceTimes"),
  ]);
  const { address } = church.content.contact;

  return (
    <PublicPage title={t("title")} intro={t("intro")}>
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-h3 font-semibold">{t("addressTitle")}</h2>
        {address ? <p className="text-body-lg">{address}</p> : <NotPublished>{t("addressEmpty")}</NotPublished>}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-h3 font-semibold">{t("timesTitle")}</h2>
        <ServiceTimes times={church.content.serviceTimes} locale={locale} emptyLabel={home("empty")} />
      </Card>
    </PublicPage>
  );
}

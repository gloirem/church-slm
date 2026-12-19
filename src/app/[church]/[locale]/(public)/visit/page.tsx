import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/status-chip";
import { formatDayAndMonth } from "@/lib/format";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { InquirySection } from "@/modules/website/inquiry-section";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getEditorial, getNextService, getProfile, getServiceSlots } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";
import { ServiceTimes } from "@/modules/website/service-times";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.visit");
  return routeMetadata("/visit", { title: t("title"), description: t("intro") });
}

export default async function VisitPage() {
  const [church, locale, t, home] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.visit"),
    getTranslations("home"),
  ]);
  const [profile, slots, next] = await Promise.all([
    getProfile(church.slug, locale),
    getServiceSlots(church.slug, locale),
    getNextService(church.slug, locale, church.timeZone),
  ]);
  const editorial = getEditorial(church.slug);
  const address = localize(editorial?.location.address, locale)?.text ?? profile.address;
  const landmark = localize(editorial?.location.landmark, locale)?.text;

  return (
    <PublicPage
      width="wide"
      title={t("title")}
      intro={t("intro")}
      eyebrow={localize(editorial?.closing_call.headline, locale)?.text}
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="eyebrow text-accent">{t("timesTitle")}</h2>
              {next && (
                <Badge tone="brand" icon="calendar">
                  {t("next", { date: formatDayAndMonth(next.date, locale) })}
                </Badge>
              )}
            </div>
            <ServiceTimes slots={slots} locale={locale} emptyLabel={home("nextService.empty")} />
          </Card>
          <Card className="flex flex-col items-start gap-3 p-6">
            <h2 className="eyebrow text-accent">{t("addressTitle")}</h2>
            {address ? (
              <>
                <p className="text-body-lg font-medium">{address}</p>
                {landmark && <p className="text-body text-neutral-600">{landmark}</p>}
                <ArrowLink href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} external>
                  {home("practical.directions")}
                </ArrowLink>
              </>
            ) : (
              <NotPublished>{t("addressEmpty")}</NotPublished>
            )}
          </Card>
          <CmsBody church={church.slug} locale={locale} slug="visit" />
        </div>

        <section aria-labelledby="visit-form" className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h2 id="visit-form" className="font-serif text-h1 font-semibold">
              {t("formTitle")}
            </h2>
            <p className="text-body text-neutral-600">{t("formIntro")}</p>
          </div>
          <InquirySection kind="visit" church={church.name} />
        </section>
      </div>
    </PublicPage>
  );
}

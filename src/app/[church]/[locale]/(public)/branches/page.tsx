import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getEditorial, getProfile, getServiceSlots } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";
import { ServiceTimes } from "@/modules/website/service-times";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.branches")]);
  return routeMetadata("/branches", { title: t("title"), description: t("intro", { church: church.name }) });
}

/**
 * The database does not expose branches to visitors yet, so this page shows
 * the main place of worship from the public profile, plus any CMS text.
 */
export default async function BranchesPage() {
  const [church, locale, t, home] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.branches"),
    getTranslations("home"),
  ]);
  const [profile, slots] = await Promise.all([getProfile(church.slug, locale), getServiceSlots(church.slug, locale)]);
  const location = getEditorial(church.slug)?.location;
  const address = localize(location?.address, locale)?.text ?? profile.address;
  const landmark = localize(location?.landmark, locale)?.text;

  return (
    <PublicPage title={t("title")} intro={t("intro", { church: church.name })}>
      <Card className="grid gap-8 p-6 md:grid-cols-2 md:p-8">
        <div className="flex flex-col items-start gap-3">
          <p className="eyebrow text-accent">{t("main")}</p>
          <h2 className="font-serif text-h1 font-semibold">{church.name}</h2>
          {address ? (
            <>
              <p className="text-body-lg">{address}</p>
              {landmark && <p className="text-body text-neutral-600">{landmark}</p>}
            </>
          ) : (
            <NotPublished>{home("practical.addressEmpty")}</NotPublished>
          )}
          <ArrowLink href="/visit" className="mt-auto">
            {home("hero.visit")}
          </ArrowLink>
        </div>
        <div className="flex flex-col gap-3 border-t border-neutral-200 pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-8">
          <h3 className="eyebrow text-neutral-600">{home("practical.times")}</h3>
          <ServiceTimes slots={slots} locale={locale} emptyLabel={home("nextService.empty")} />
        </div>
      </Card>
      <CmsBody church={church.slug} locale={locale} slug="branches" />
    </PublicPage>
  );
}

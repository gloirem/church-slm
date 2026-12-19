import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getBranches, getProfile, getServiceSlots } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";
import { ServiceTimes } from "@/modules/website/service-times";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.branches")]);
  return routeMetadata("/branches", { title: t("title"), description: t("intro", { church: church.name }) });
}

/**
 * Places of worship from the public branch listing (`public_branches`): the
 * headquarters first, shown with the church's public address, landmark and
 * service times; then every other active branch with the address it filled in.
 */
export default async function BranchesPage() {
  const [church, locale, t, home] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.branches"),
    getTranslations("home"),
  ]);
  const [profile, slots, branches] = await Promise.all([
    getProfile(church.slug, locale),
    getServiceSlots(church.slug, locale),
    getBranches(church.slug),
  ]);
  const headquarters = branches.find((branch) => branch.isHeadquarters);
  const others = branches.filter((branch) => !branch.isHeadquarters);
  const address = profile.address ?? headquarters?.address ?? null;

  return (
    <PublicPage band="visit" title={t("title")} intro={t("intro", { church: church.name })}>
      <Card className="grid gap-8 p-6 md:grid-cols-2 md:p-8">
        <div className="flex flex-col items-start gap-3">
          <p className="eyebrow text-accent">{t("main")}</p>
          <h2 className="font-serif text-h1 font-semibold">{church.name}</h2>
          {address ? (
            <>
              <p className="text-body-lg">{address}</p>
              {profile.landmark && <p className="text-body text-neutral-600">{profile.landmark}</p>}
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
      {others.length > 0 && (
        <section aria-labelledby="other-branches" className="flex flex-col gap-4">
          <h2 id="other-branches" className="eyebrow text-accent">
            {t("others")}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {others.map((branch) => (
              <li key={branch.id}>
                <Card className="flex h-full flex-col items-start gap-2 p-6">
                  <h3 className="font-serif text-h2 font-semibold">{branch.name}</h3>
                  {branch.address ? (
                    <p className="text-body text-neutral-700">{branch.address}</p>
                  ) : (
                    <NotPublished>{home("practical.addressEmpty")}</NotPublished>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CmsBody church={church.slug} locale={locale} slug="branches" />
    </PublicPage>
  );
}

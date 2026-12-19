import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { ArrowLink, NotPublished, PublicPage } from "@/modules/website/public-page";
import { getProfile, getServiceSlots } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";
import { ServiceTimes } from "@/modules/website/service-times";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.live")]);
  return routeMetadata("/live", { title: t("title"), description: t("intro", { church: church.name }) });
}

/** Links to the church's own channels. Nothing is embedded, so the page costs almost no data. */
export default async function LivePage() {
  const [church, locale, t, home] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.live"),
    getTranslations("home"),
  ]);
  const [profile, slots] = await Promise.all([getProfile(church.slug, locale), getServiceSlots(church.slug, locale)]);
  const channels = [
    profile.social.youtube && { href: profile.social.youtube, label: t("youtube") },
    profile.social.facebook && { href: profile.social.facebook, label: t("facebook") },
  ].filter((channel) => !!channel);

  return (
    <PublicPage band="live" title={t("title")} intro={t("intro", { church: church.name })}>
      <Card className="flex flex-col gap-4 p-6 md:p-8">
        <h2 className="eyebrow text-accent">{t("channels")}</h2>
        {channels.length > 0 ? (
          <>
            <ul className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              {channels.map((channel, index) => (
                <li key={channel.href}>
                  <a
                    href={channel.href}
                    rel="noopener noreferrer"
                    className={buttonClasses(index === 0 ? "primary" : "secondary", "w-full sm:w-auto")}
                  >
                    <Icon name="play" className="size-4" />
                    {channel.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-body-sm text-neutral-600">{t("dataHint")}</p>
          </>
        ) : (
          <NotPublished>{t("empty")}</NotPublished>
        )}
      </Card>
      <Card className="flex flex-col gap-3 p-6 md:p-8">
        <h2 className="eyebrow text-neutral-600">{home("practical.times")}</h2>
        <ServiceTimes slots={slots} locale={locale} emptyLabel={home("nextService.empty")} />
      </Card>
      <CmsBody church={church.slug} locale={locale} slug="live" />
      <ArrowLink href="/sermons">{t("sermonsLink")}</ArrowLink>
    </PublicPage>
  );
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CmsBody } from "@/modules/website/cms-body";
import { NotPublished, PublicPage } from "@/modules/website/public-page";
import { getEditorial, getPage, getProfile } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.leadership")]);
  return routeMetadata("/leadership", { title: t("title"), description: t("intro", { church: church.name }) });
}

export default async function LeadershipPage() {
  const [church, locale, t] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.leadership"),
  ]);
  const [profile, page] = await Promise.all([getProfile(church.slug, locale), getPage(church.slug, locale, "leadership")]);
  const editorial = getEditorial(church.slug);
  const text = (value: unknown) => localize(value, locale)?.text ?? null;
  const names = text(editorial?.pastors.names) ?? profile.pastorName;
  const title = text(editorial?.pastors.title) ?? profile.pastorTitle;
  const message = text(editorial?.pastors.church_description) ?? profile.pastorMessage;

  return (
    <PublicPage title={t("title")} intro={t("intro", { church: church.name })}>
      {names ? (
        <Card className="flex flex-col items-start gap-4 bg-brand-soft p-6 md:p-10">
          {title && <p className="eyebrow text-accent">{title}</p>}
          <h2 className="font-serif text-display-sm font-semibold text-balance">{names}</h2>
          {message && <p className="text-body-lg text-neutral-700">{message}</p>}
          <Link href="/contact" className={buttonClasses("primary", "mt-2")}>
            {t("appointment")}
          </Link>
        </Card>
      ) : (
        !page?.body && <NotPublished>{t("empty")}</NotPublished>
      )}
      <CmsBody church={church.slug} locale={locale} slug="leadership" />
    </PublicPage>
  );
}

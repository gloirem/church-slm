import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { InquirySection } from "@/modules/website/inquiry-section";
import { PublicPage } from "@/modules/website/public-page";
import { getEditorial, getProfile } from "@/modules/website/repository";
import { routeMetadata } from "@/modules/website/route-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.contact")]);
  return routeMetadata("/contact", { title: t("title"), description: t("intro", { church: church.name }) });
}

const LINK = "font-medium text-brand underline underline-offset-4 hover:text-brand-hover";

export default async function ContactPage() {
  const [church, locale, t, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("pages.contact"),
    getTranslations("common"),
  ]);
  const profile = await getProfile(church.slug, locale);
  const address = localize(getEditorial(church.slug)?.location.address, locale)?.text ?? profile.address;
  const rows = [
    { key: "address", value: address },
    { key: "phone", value: profile.phone, href: profile.phone && `tel:${profile.phone.replace(/[^+\d]/g, "")}` },
    { key: "whatsapp", value: profile.whatsappUrl && t("whatsappAction"), href: profile.whatsappUrl },
    { key: "email", value: profile.email, href: profile.email && `mailto:${profile.email}` },
  ] as const;

  return (
    <PublicPage width="wide" title={t("title")} intro={t("intro", { church: church.name })}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        <Card className="self-start p-6">
          <dl className="flex flex-col divide-y divide-neutral-200">
            {rows.map((row) => (
              <div key={row.key} className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0">
                <dt className="eyebrow text-neutral-600">{t(row.key)}</dt>
                <dd className={row.value ? "text-body-lg break-words" : "text-body text-neutral-600"}>
                  {row.value && "href" in row && row.href ? (
                    <a href={row.href} rel="noopener noreferrer" className={LINK}>
                      {row.value}
                    </a>
                  ) : (
                    (row.value ?? common("notPublished"))
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <section aria-labelledby="contact-form" className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h2 id="contact-form" className="font-serif text-h1 font-semibold">
              {t("formTitle")}
            </h2>
            <p className="text-body text-neutral-600">{t("formIntro")}</p>
          </div>
          <InquirySection kind="contact" church={church.name} />
        </section>
      </div>
    </PublicPage>
  );
}

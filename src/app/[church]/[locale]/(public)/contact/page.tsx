import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentChurch } from "@/lib/tenant/current";
import { PublicPage } from "@/modules/website/public-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.contact");
  return { title: t("title") };
}

export default async function ContactPage() {
  const [church, t, common] = await Promise.all([
    getCurrentChurch(),
    getTranslations("pages.contact"),
    getTranslations("common"),
  ]);

  return (
    <PublicPage title={t("title")} intro={t("intro", { church: church.name })}>
      <Card className="p-5">
        <dl className="flex flex-col divide-y divide-neutral-200">
          {(["address", "phone", "whatsapp", "email"] as const).map((key) => (
            <div key={key} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:justify-between">
              <dt className="text-body-sm font-semibold text-neutral-600">{t(key)}</dt>
              <dd className={church.content.contact[key] ? "text-body" : "text-body text-neutral-600"}>
                {church.content.contact[key] ?? common("notPublished")}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </PublicPage>
  );
}

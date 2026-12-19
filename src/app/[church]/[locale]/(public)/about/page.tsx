import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getCurrentChurch } from "@/lib/tenant/current";
import { NotPublished, PublicPage } from "@/modules/website/public-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.about");
  return { title: t("title") };
}

export default async function AboutPage() {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("pages.about")]);

  return (
    <PublicPage title={t("title")} intro={t("intro", { church: church.name })}>
      <NotPublished>{t("empty")}</NotPublished>
    </PublicPage>
  );
}

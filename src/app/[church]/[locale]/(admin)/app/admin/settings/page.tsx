import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { addDays } from "@/modules/activities/model";
import { loadLastBackup } from "@/modules/administration/backup";
import { loadSettings } from "@/modules/administration/queries";
import { AdminTabs, SettingsView } from "@/modules/administration/views";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("administration");
  return { title: t("pages.settings") };
}

/** Administration → Paramètres, as in SLM App v7.5. */
export default async function AdminSettingsPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("administration"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId || !(access.can("settings.view") || access.can("settings.manage") || access.can("organization.edit"))) return <NoAccess />;
  const [data, lastBackup] = await Promise.all([loadSettings(access), loadLastBackup(access)]);
  if (!data) return <NoAccess />;
  const context = { access, locale, timeZone: church.timeZone, formLabels };
  return (
    <>
      <PageHeader title={t("pages.settings")} description={t("descriptions.settings")} />
      <AdminTabs current="settings" />
      {await SettingsView({ context, data, branches: access.branches, externalSite: church.externalSite, lastBackup, backupIsOld: lastBackup !== null && lastBackup.slice(0, 10) < addDays(todayIn(church.timeZone), -30) })}
    </>
  );
}

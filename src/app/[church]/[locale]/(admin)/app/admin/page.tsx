import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { loadAccounts } from "@/modules/administration/queries";
import { AdminTabs, AccountsView } from "@/modules/administration/views";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("administration");
  return { title: t("pages.accounts") };
}

/** Administration → Comptes, as in SLM App v7.5. */
export default async function AdminAccountsPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("administration"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId || !(access.can("access.view"))) return <NoAccess />;
  const data = await loadAccounts(access);
  if (!data) return <NoAccess />;
  const context = { access, locale, timeZone: church.timeZone, formLabels };
  return (
    <>
      <PageHeader title={t("pages.accounts")} description={t("descriptions.accounts")} />
      <AdminTabs current="accounts" />
      {await AccountsView({ context, data })}
    </>
  );
}

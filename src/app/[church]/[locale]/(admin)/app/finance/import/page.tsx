import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { ImportForm } from "@/modules/finance/import-form";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("import.title") };
}

/** Brings in the books kept in the earlier finance tool. The file never leaves the church's own session. */
export default async function FinanceImportPage() {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("finance")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.manage")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const keys = ["choose", "chooseHelper", "notFinanceFile", "found", "entries", "accounts", "projects", "pledges", "recurring", "budgetYears", "period", "start", "working", "done", "added", "nothingNew"] as const;
  const labels = { ...(Object.fromEntries(keys.map((key) => [key, t(`import.${key}`)])) as Record<(typeof keys)[number], string>), errors: { notFinanceFile: t("import.notFinanceFile"), notAllowed: t("import.errors.notAllowed"), failed: t("import.errors.failed"), notConnected: t("import.errors.notConnected"), signedOut: t("import.errors.signedOut") } };

  return (
    <>
      <PageHeader
        title={t("import.title")}
        description={t("import.body")}
        actions={
          <Link href="/app/finance" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <Panel>
        <ImportForm labels={labels} />
        <p className="text-body-sm text-neutral-600">{t("import.safe")}</p>
      </Panel>
    </>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch } from "@/lib/tenant/current";
import { AssetForm } from "@/modules/assets/forms";
import { editsAssets, loadDepartments } from "@/modules/assets/queries";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { loadBranchChoices } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assets");
  return { title: t("new") };
}

export default async function NewAssetPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("assets"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  if (!editsAssets(access)) return <NoAccess />;
  const [branches, departments] = await Promise.all([loadBranchChoices(access), loadDepartments(access)]);
  return (
    <>
      <PageHeader title={t("new")} description={t("newBody")} />
      <Panel className="max-w-3xl"><AssetForm asset={null} hasReadings={false} branches={branches} departments={departments} formLabels={formLabels} /></Panel>
    </>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActivityForm } from "@/modules/activities/activity-form";
import { editsCalendar } from "@/modules/activities/queries";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { loadBranchChoices } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("activities");
  return { title: t("new") };
}

export default async function NewActivityPage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("activities"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  if (!editsCalendar(access)) return <NoAccess />;
  const branches = await loadBranchChoices(access);
  return (
    <>
      <PageHeader title={t("new")} description={t("newBody")} />
      <Panel className="max-w-3xl">
        <ActivityForm activity={null} speakers={[]} branches={branches} formLabels={formLabels} />
      </Panel>
    </>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { loadStudent } from "@/modules/academy/queries";
import { StudentFile } from "@/modules/academy/student-file";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy");
  return { title: t("students.pageTitle"), robots: { index: false } };
}

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, t, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const staff = (["academy.view", "academy.manage", "academy.finance", "academy.certify"] as const).some((perm) => access.can(perm));
  if (!staff) return <NoAccess />;
  const data = await loadStudent(access, id);
  if (!data) return <NoAccess />;
  return (
    <>
      <PageHeader title={`${data.student.first_name} ${data.student.last_name}`} actions={<Link href="/app/academy?tab=students" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <StudentFile data={data} locale={locale} today={todayIn(church.timeZone)} formLabels={formLabels} can={{ manage: access.can("academy.manage"), finance: access.can("academy.finance"), certify: access.can("academy.certify") }} />
    </>
  );
}

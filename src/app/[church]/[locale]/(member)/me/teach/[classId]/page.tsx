import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ClassWorkspace } from "@/modules/academy/class-workspace";
import { loadClass, loadMyAcademy } from "@/modules/academy/queries";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy");
  return { title: t("classes.pageTitle"), robots: { index: false } };
}

/** One class, as its instructor sees it: teaching tools only. The database checks each action again. */
export default async function TeachClassPage({ params }: { params: Promise<{ classId: string }> }) {
  const [{ classId }, church, locale, t, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(classId).success) return <NoAccess />;
  const mine = await loadMyAcademy(access);
  const assignment = mine?.instructor?.status === "approved" ? mine.taught.find((row) => row.class_id === classId) : undefined;
  if (!assignment) return <NoAccess />;
  const data = await loadClass(access, classId);
  if (!data) return <NoAccess />;
  return (
    <>
      <PageHeader title={data.klass.title} actions={<Link href="/me/teach" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <ClassWorkspace
        data={data}
        locale={locale}
        timeZone={church.timeZone}
        formLabels={formLabels}
        canManage={false}
        canGrade={assignment.can_grade}
        isLead={assignment.role === "lead" && assignment.can_grade}
        courses={[]}
        branches={[]}
        candidates={[]}
        courseHref={`/me/teach/courses/${data.klass.course_id}`}
      />
    </>
  );
}

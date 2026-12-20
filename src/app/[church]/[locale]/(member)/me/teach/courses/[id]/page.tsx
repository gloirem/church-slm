import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { CourseEditor } from "@/modules/academy/course-editor";
import { loadCourse, loadMyAcademy } from "@/modules/academy/queries";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy");
  return { title: t("course.title"), robots: { index: false } };
}

/** Course content for an instructor who teaches it: lessons, files and assessments; not the catalogue details. */
export default async function TeachCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, t, formLabels] = await Promise.all([params, getCurrentChurch(), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const mine = await loadMyAcademy(access);
  const taughtClasses = new Set(mine?.instructor?.status === "approved" ? mine.taught.map((row) => row.class_id) : []);
  if (!mine || !mine.classes.some((row) => taughtClasses.has(row.id) && row.course_id === id)) return <NoAccess />;
  const data = await loadCourse(access, id);
  if (!data) return <NoAccess />;
  return (
    <>
      <PageHeader title={`${data.course.code} · ${data.course.title}`} description={t("course.description")} actions={<Link href="/me/teach" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <CourseEditor data={data} formLabels={formLabels} canEditDetails={false} />
    </>
  );
}

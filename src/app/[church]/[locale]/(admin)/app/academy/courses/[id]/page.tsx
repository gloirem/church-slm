import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { CourseEditor } from "@/modules/academy/course-editor";
import { loadCourse } from "@/modules/academy/queries";
import { getMembersAccess } from "@/modules/members/access";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy");
  return { title: t("course.title"), robots: { index: false } };
}

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, t, formLabels] = await Promise.all([params, getCurrentChurch(), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const staff = (["academy.view", "academy.manage", "academy.finance", "academy.certify"] as const).some((perm) => access.can(perm));
  if (!staff) return <NoAccess />;
  const data = await loadCourse(access, id);
  if (!data) return <NoAccess />;
  const catalogue = access.can("academy.manage") && access.branchesFor("academy.manage").length === access.branches.length;
  return (
    <>
      <PageHeader title={`${data.course.code} · ${data.course.title}`} description={t("course.description")} actions={<Link href="/app/academy?tab=catalogue" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <CourseEditor data={data} formLabels={formLabels} canEditDetails={catalogue} />
      <DeleteRecord kind="course" id={data.course.id} allowed={catalogue} redirectTo="/app/academy?tab=catalogue" />
    </>
  );
}

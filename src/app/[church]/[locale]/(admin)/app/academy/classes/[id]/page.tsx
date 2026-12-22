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
import { ClassWorkspace } from "@/modules/academy/class-workspace";
import { loadClass } from "@/modules/academy/queries";
import { getMembersAccess } from "@/modules/members/access";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy");
  return { title: t("classes.pageTitle"), robots: { index: false } };
}

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, church, locale, t, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success || !access.supabase || !access.organizationId) return <NoAccess />;
  const staff = (["academy.view", "academy.manage", "academy.finance", "academy.certify"] as const).some((perm) => access.can(perm));
  if (!staff) return <NoAccess />;
  const data = await loadClass(access, id);
  if (!data) return <NoAccess />;
  const manageBranches = access.branchesFor("academy.manage");
  const canManage = manageBranches.some((branch) => branch.id === data.klass.branch_id);
  const [{ data: courses }, { data: students }] = await Promise.all([
    access.supabase.from("academy_courses").select("id, code, title").eq("organization_id", access.organizationId).order("code"),
    canManage ? access.supabase.from("academy_students").select("id, first_name, last_name, student_number").eq("organization_id", access.organizationId).eq("status", "active").order("last_name").limit(1000) : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string; student_number: string }[] }),
  ]);
  const inClass = new Set(data.enrolments.filter((row) => !["withdrawn", "declined"].includes(row.status)).map((row) => row.student_id));
  return (
    <>
      <PageHeader title={data.klass.title} actions={<Link href="/app/academy?tab=classes" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <ClassWorkspace
        data={data}
        locale={locale}
        timeZone={church.timeZone}
        formLabels={formLabels}
        canManage={canManage}
        canGrade={canManage}
        isLead={false}
        courses={courses ?? []}
        branches={manageBranches}
        candidates={(students ?? []).filter((row) => !inClass.has(row.id)).map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name} · ${row.student_number}` }))}
        courseHref={`/app/academy/courses/${data.klass.course_id}`}
      />
      <DeleteRecord kind="class" id={data.klass.id} allowed={canManage} redirectTo="/app/academy?tab=classes" />
    </>
  );
}

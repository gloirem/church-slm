import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { loadMyAcademy } from "@/modules/academy/queries";
import { TONE } from "@/modules/academy/views-admin";
import { Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.teach");
  return { title: t("title") };
}

/** An instructor's classes: every class they are assigned to, whatever branch it belongs to. */
export default async function TeachPage() {
  const [church, locale, t, a] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("academy.teach"), getTranslations("academy")]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{a("preview")}</Notice>;
  await connection();
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  const data = await loadMyAcademy(access);
  const teacher = data?.instructor;
  if (!data || !teacher || teacher.status !== "approved") {
    return (<><PageHeader title={t("title")} actions={back} /><EmptyState title={teacher ? t("notApproved") : t("notInstructor")} /></>);
  }
  const courseName = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const role = new Map(data.taught.map((row) => [row.class_id, row]));
  const classes = data.classes.filter((row) => role.has(row.id));
  return (
    <>
      <PageHeader title={t("title")} description={t("description", { name: `${teacher.first_name} ${teacher.last_name}` })} actions={back} />
      <Panel title={t("classes")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {classes.map((row) => {
            const r = role.get(row.id)!;
            return (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="min-w-0">
                  <Link href={`/me/teach/${row.id}`} className="font-medium text-primary-700">{row.title}</Link>
                  <span className="block text-caption text-neutral-600">{[courseName.get(row.course_id), a(`roles.${r.role}`), r.can_grade ? a("classes.grades") : null, row.starts_on ? formatDayAndMonth(row.starts_on, locale) : null].filter(Boolean).join(" · ")}</span>
                </span>
                <Badge tone={TONE[row.status]}>{a(`classStatus.${row.status}`)}</Badge>
              </li>
            );
          })}
          {classes.length === 0 && <li className="py-3 text-neutral-600">{t("noClasses")}</li>}
        </ul>
      </Panel>
    </>
  );
}

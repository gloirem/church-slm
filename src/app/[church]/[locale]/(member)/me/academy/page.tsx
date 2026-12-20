import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatMoney, type CurrencyCode } from "@/lib/format";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { joinAcademy, requestEnrolment } from "@/modules/academy/actions";
import { loadMyAcademy } from "@/modules/academy/queries";
import { TONE } from "@/modules/academy/views-admin";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.me");
  return { title: t("title") };
}

/** A student's own Academy: courses, programmes, certificates, fees, and classes open to join. */
export default async function MyAcademyPage() {
  const [church, locale, t, a, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("academy.me"), getTranslations("academy"), getFormLabels()]);
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  if (!isModuleEnabled(church, "academy")) return (<><PageHeader title={t("title")} actions={back} /><EmptyState title={t("notOffered")} /></>);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{a("preview")}</Notice>;
  await connection();
  const data = await loadMyAcademy(access);
  if (!data) return (<><PageHeader title={t("title")} actions={back} /><Notice tone="error">{t("failed")}</Notice></>);
  const day = (value: string) => formatDayAndMonth(value, locale);
  const money = (amount: number, currency: string) => formatMoney(amount, currency as CurrencyCode, locale);
  const courseName = new Map(data.courses.map((row) => [row.id, row.title]));
  const className = new Map(data.classes.map((row) => [row.id, row]));
  const programmeName = new Map(data.programmes.map((row) => [row.id, row.title]));
  const s = data.student;
  const mine = new Set(data.enrolments.filter((row) => !["withdrawn", "declined"].includes(row.status)).map((row) => row.class_id));
  const myClassIds = new Set(data.enrolments.map((row) => row.class_id));
  const news = data.announcements.filter((row) => row.class_id === null || myClassIds.has(row.class_id)).slice(0, 6);
  const due = data.balance ? Object.entries(data.balance).filter(([, b]) => b.due > 0) : [];
  return (
    <>
      <PageHeader title={t("title")} description={s ? t("number", { number: s.student_number }) : t("description")} actions={back} />
      {data.instructor?.status === "approved" && (
        <Notice tone="info"><Link href="/me/teach" className="font-medium text-primary-700 hover:underline">{t("teachLink")}</Link></Notice>
      )}
      {!s ? (
        <Panel title={t("joinTitle")} description={data.hasMemberRecord ? t("joinBody") : t("noRecordBody")}>
          {data.hasMemberRecord && <ActionForm action={joinAcademy} labels={formLabels} submitLabel={t("join")} variant="primary" connected />}
          <p className="text-body-sm"><Link href="/academy" className="font-medium text-primary-700">{t("catalogue")}</Link></p>
        </Panel>
      ) : (
        <>
          {s.status !== "active" && <Notice tone="pending">{t("inactive", { status: a(`studentStatus.${s.status}`) })}</Notice>}
          <Panel title={t("courses")}>
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.enrolments.map((row) => {
                const klass = className.get(row.class_id);
                const open = ["enrolled", "completed", "failed"].includes(row.status);
                return (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="min-w-0">
                      {open ? <Link href={`/me/academy/${row.id}`} className="font-medium text-primary-700">{courseName.get(row.course_id) ?? "—"}</Link> : <span className="font-medium">{courseName.get(row.course_id) ?? "—"}</span>}
                      <span className="block text-caption text-neutral-600">{[klass?.title, klass ? a(`deliveries.${klass.delivery}`) : null, row.final_grade ? t("grade", { grade: row.final_grade }) : null].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Badge tone={TONE[row.status]}>{a(`enrolmentStatus.${row.status}`)}</Badge>
                  </li>
                );
              })}
              {data.enrolments.length === 0 && <li className="py-3 text-neutral-600">{t("noCourses")}</li>}
            </ul>
          </Panel>
          {s.status === "active" && data.openClasses.some((row) => !mine.has(row.id)) && (
            <Panel title={t("openClasses")} description={t("openClassesBody")}>
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {data.openClasses.filter((row) => !mine.has(row.id)).map((row) => (
                  <li key={row.id} className="flex flex-col gap-2 py-3">
                    <span>
                      <span className="font-medium">{courseName.get(row.course_id) ?? row.title}</span>
                      <span className="block text-caption text-neutral-600">{[row.title, a(`paces.${row.pace}`), a(`deliveries.${row.delivery}`), row.place, row.starts_on ? t("starts", { date: day(row.starts_on) }) : null].filter(Boolean).join(" · ")}</span>
                    </span>
                    <ActionForm action={requestEnrolment.bind(null, row.id)} labels={formLabels} submitLabel={t("request")} variant="secondary" connected />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {data.programmeEnrolments.length > 0 && (
            <Panel title={t("programmes")}>
              <ul className="flex flex-col gap-2 text-body-sm">
                {data.programmeEnrolments.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2">
                    <span>{programmeName.get(row.programme_id) ?? "—"}</span>
                    <Badge tone={TONE[row.status]}>{a(`enrolmentStatus.${row.status}`)}</Badge>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title={t("certificates")}>
            <ul className="flex flex-col gap-2 text-body-sm">
              {data.certificates.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/me/academy/certificate/${row.id}`} className="font-medium text-primary-700">{row.title}</Link>
                  <span className="flex items-center gap-2 text-caption text-neutral-600">{row.number} · {day(row.issued_on)} <Badge tone={TONE[row.status]}>{a(`certificateStatus.${row.status}`)}</Badge></span>
                </li>
              ))}
              {data.certificates.length === 0 && <li className="text-neutral-600">{t("noCertificates")}</li>}
            </ul>
          </Panel>
          <Panel title={t("fees")} description={t("feesBody")}>
            {due.length === 0 ? <p className="text-body-sm text-neutral-600">{t("nothingDue")}</p> : (
              <ul className="flex flex-col gap-1 text-body-sm">
                {due.map(([currency, b]) => <li key={currency} className="font-semibold">{t("due", { amount: money(b.due, currency) })}</li>)}
              </ul>
            )}
            {data.charges.length > 0 && (
              <ul className="flex flex-col gap-1 text-caption text-neutral-700">
                {data.charges.map((row) => <li key={row.id}>{row.label} · {row.kind === "scholarship" ? "−" : ""}{money(Number(row.amount), row.currency)}</li>)}
              </ul>
            )}
            {data.payments.length > 0 && (
              <ul className="flex flex-col gap-1 text-body-sm">
                {data.payments.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/me/academy/receipt/${row.id}`} className="text-primary-700">{row.receipt_number}</Link>
                    <span className="text-caption text-neutral-600">{money(Number(row.amount), row.currency)} · {day(row.received_on)} · {a(`finStatus.${row.fin_status}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
      {news.length > 0 && (
        <Panel title={t("news")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {news.map((row) => (
              <li key={row.id} className="py-2">
                <span className="font-medium">{row.title}</span>
                <span className="block whitespace-pre-line text-neutral-700">{row.body}</span>
                <span className="text-caption text-neutral-600">{[row.class_id ? className.get(row.class_id)?.title : t("allAcademy"), row.by_name, day(row.created_at.slice(0, 10))].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

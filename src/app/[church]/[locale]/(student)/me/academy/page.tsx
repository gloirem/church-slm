import type { Metadata } from "next";
import Image from "next/image";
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
import { requestEnrolment } from "@/modules/academy/actions";
import { percentOf } from "@/modules/academy/model";
import { loadMyAcademy } from "@/modules/academy/queries";
import { courseArt, ProgressBar, StudentBand } from "@/modules/academy/student-ui";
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
  if (!isModuleEnabled(church, "academy")) return (<div className="student-column"><PageHeader title={t("title")} actions={back} /><EmptyState title={t("notOffered")} /></div>);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{a("preview")}</Notice>;
  await connection();
  const data = await loadMyAcademy(access);
  if (!data) return (<div className="student-column"><PageHeader title={t("title")} actions={back} /><Notice tone="error">{t("failed")}</Notice></div>);
  const day = (value: string) => formatDayAndMonth(value, locale);
  const money = (amount: number, currency: string) => formatMoney(amount, currency as CurrencyCode, locale);
  const courseName = new Map(data.courses.map((row) => [row.id, row.title]));
  const className = new Map(data.classes.map((row) => [row.id, row]));
  const programmeName = new Map(data.programmes.map((row) => [row.id, row.title]));
  const s = data.student;
  const mine = new Set(data.enrolments.filter((row) => !["withdrawn", "declined"].includes(row.status)).map((row) => row.class_id));
  const myClassIds = new Set(data.enrolments.map((row) => row.class_id));
  const news = data.announcements.filter((row) => row.class_id === null || myClassIds.has(row.class_id)).slice(0, 6);
  const external = Boolean(s && s.external && !data.hasMemberRecord);
  const learning = data.enrolments
    .filter((row) => ["enrolled", "completed", "failed"].includes(row.status))
    .map((row) => {
      const lessons = data.lessons.filter((lesson) => lesson.course_id === row.course_id);
      const ids = new Set(lessons.map((lesson) => lesson.id));
      const done = data.progress.filter((entry) => entry.enrolment_id === row.id && ids.has(entry.lesson_id)).length;
      return { ...row, total: lessons.length, done, percent: percentOf(done, lessons.length) };
    });
  const resume = learning.find((row) => row.status === "enrolled" && row.total > 0);
  const codeOf = new Map(data.courses.map((row) => [row.id, row.code]));
  const coverOf = (courseId: string) => courseArt(church, codeOf.get(courseId)).cover;
  const waiting = data.enrolments.filter((row) => row.status === "requested");
  const courseOf = new Map(data.courses.map((row) => [row.id, row]));
  const open = s && s.status !== "active" ? [] : data.openClasses.filter((row) => !mine.has(row.id));
  const due = data.balance ? Object.entries(data.balance).filter(([, b]) => b.due > 0) : [];
  return (
    <>
      <StudentBand portrait image={church.academyArt?.portrait} back={external ? undefined : { href: MEMBER_HOME, label: t("back") }} kicker={s ? t("number", { number: s.student_number }) : undefined} title={s ? t("hello", { name: s.first_name }) : t("title")}>
        <p className="max-w-[34ch] text-h4 text-white/85">{learning.length > 0 ? t("helloBody") : t("description")}</p>
        {resume && (
          <div className="flex w-full max-w-md flex-col gap-3 pt-2">
            <ProgressBar percent={resume.percent} label={courseName.get(resume.course_id) ?? ""} light />
            <Link href={`/me/academy/${resume.id}`} className="student-go">{resume.done === 0 ? t("begin") : resume.done >= resume.total ? t("toAssess") : t("continue")}</Link>
          </div>
        )}
      </StudentBand>
      <div className="student-column">
      {data.instructor?.status === "approved" && (
        <Notice tone="info"><Link href="/me/teach" className="font-medium text-primary-700 hover:underline">{t("teachLink")}</Link></Notice>
      )}
      {s && s.status !== "active" && <Notice tone="pending">{t("inactive", { status: a(`studentStatus.${s.status}`) })}</Notice>}
      {!s && !data.hasMemberRecord && <Notice tone="info">{t("noRecordBody")}</Notice>}
      {learning.length > 0 && (
        <Panel title={t("courses")}>
          <ul className="flex flex-col gap-4">
            {learning.map((row) => (
              <li key={row.id} className="student-card">
                {coverOf(row.course_id) && <span className="student-card__image"><Image src={coverOf(row.course_id)!} alt="" fill sizes="(max-width: 48rem) 100vw, 18rem" /></span>}
                <div className="student-card__body">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0">
                    <Link href={`/me/academy/${row.id}`} className="text-h3 font-extrabold tracking-tight text-neutral-900 hover:text-link">{courseName.get(row.course_id) ?? "—"}</Link>
                    <span className="block text-caption text-neutral-600">{[className.get(row.class_id)?.title, row.final_grade ? t("grade", { grade: row.final_grade }) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Badge tone={TONE[row.status]}>{a(`enrolmentStatus.${row.status}`)}</Badge>
                </div>
                {row.total > 0 && (
                  <div className="flex items-center gap-3">
                    <ProgressBar percent={row.percent} label={courseName.get(row.course_id) ?? ""} />
                    <span className="shrink-0 text-caption text-neutral-600">{t("lessonsOf", { done: row.done, total: row.total })}</span>
                  </div>
                )}
                <Link href={`/me/academy/${row.id}`} className={buttonClasses(row.status === "enrolled" ? "primary" : "secondary", "w-full sm:w-fit")}>
                  {row.status !== "enrolled" ? t("reopen") : row.done === 0 ? t("begin") : row.done >= row.total ? t("toAssess") : t("continue")}
                </Link>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {waiting.length > 0 && (
        <Panel title={t("waiting")} description={t("waitingBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body">
            {waiting.map((row) => <li key={row.id} className="py-2 font-medium text-neutral-900">{courseName.get(row.course_id) ?? "—"}</li>)}
          </ul>
        </Panel>
      )}
      {(s || data.hasMemberRecord) && (open.length > 0 || learning.length + waiting.length === 0) && (
        <Panel title={t("openClasses")} description={open.length > 0 ? t("openClassesBody") : t("noOpenClasses")}>
          {open.length > 0 && (
            <ul className="flex flex-col gap-4">
              {open.map((row) => (
                <li key={row.id} className="student-card">
                  {coverOf(row.course_id) && <span className="student-card__image"><Image src={coverOf(row.course_id)!} alt="" fill sizes="(max-width: 48rem) 100vw, 18rem" /></span>}
                  <div className="student-card__body">
                  <span>
                    <span className="block text-h3 font-extrabold tracking-tight text-neutral-900">{courseName.get(row.course_id) ?? row.title}</span>
                    <span className="block text-caption text-neutral-600">{[a(`paces.${row.pace}`), a(`deliveries.${row.delivery}`), row.place, row.starts_on ? t("starts", { date: day(row.starts_on) }) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  {courseOf.get(row.course_id)?.description && <p className="text-body-sm text-neutral-700">{courseOf.get(row.course_id)?.description}</p>}
                  <ActionForm action={requestEnrolment.bind(null, row.id, Boolean(s))} labels={formLabels} submitLabel={t("request")} connected />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {s && (
        <>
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
          {(data.certificates.length > 0 || learning.length > 0) && <Panel title={t("certificates")}>
            <ul className="flex flex-col gap-2 text-body-sm">
              {data.certificates.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/me/academy/certificate/${row.id}`} className="font-medium text-primary-700">{row.title}</Link>
                  <span className="flex items-center gap-2 text-caption text-neutral-600">{row.number} · {day(row.issued_on)} <Badge tone={TONE[row.status]}>{a(`certificateStatus.${row.status}`)}</Badge></span>
                </li>
              ))}
              {data.certificates.length === 0 && <li className="text-neutral-600">{t("noCertificates")}</li>}
            </ul>
          </Panel>}
          {(due.length > 0 || data.charges.length > 0 || data.payments.length > 0) && <Panel title={t("fees")} description={t("feesBody")}>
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
          </Panel>}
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
      </div>
    </>
  );
}

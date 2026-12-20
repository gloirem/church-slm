import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { markLesson } from "@/modules/academy/actions";
import { OpenAcademyFile, TakeAssessment, type TakeLabels } from "@/modules/academy/client";
import { embedUrl } from "@/modules/academy/model";
import { loadLearning } from "@/modules/academy/queries";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { ActionForm } from "@/modules/cms/action-form";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.learn");
  return { title: t("title"), robots: { index: false } };
}

/** Inside one course: lessons in order, files, sessions, assessments and the student's own results. */
export default async function LearnPage({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const [{ enrolmentId }, church, locale, t, a, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy.learn"), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{a("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(enrolmentId).success) return <NoAccess />;
  const data = await loadLearning(access, enrolmentId);
  if (!data || !data.course) return <NoAccess />;
  const e = data.enrolment;
  const active = e.status === "enrolled";
  const time = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: church.timeZone }).format(new Date(value));
  const take: TakeLabels = {
    start: t("take.start"), resume: t("take.resume"), submit: t("take.submit"), submitting: t("take.submitting"), confirm: t("take.confirm"), timeLeft: t.raw("take.timeLeft") as string, timeOver: t("take.timeOver"),
    points: t.raw("take.points") as string, yourText: t("take.yourText"), file: t("take.file"), submitted: t("take.submitted"), graded: t("take.graded"), failed: t("take.failed"),
    upload: { uploading: a("upload.uploading"), done: a("upload.done"), failed: a("upload.failed"), tooLarge: a("upload.tooLarge"), type: a("upload.type") },
    errors: { failed: t("take.failed"), notAllowed: t("take.errors.notAllowed"), rule: t("take.errors.rule"), invalid: t("take.errors.invalid") },
  };
  const r = data.result;
  return (
    <>
      <PageHeader title={data.course.title} description={[data.klass?.title ?? data.course.code, data.instructors.join(", ")].filter(Boolean).join(" · ")} actions={<Link href="/me/academy" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      {!active && <Notice tone={e.status === "completed" ? "success" : "info"}>{t("closed", { status: a(`enrolmentStatus.${e.status}`) })}</Notice>}
      {r && (
        <Panel title={t("progress")}>
          <dl className="grid grid-cols-2 gap-3 text-body-sm sm:grid-cols-4">
            <div><dt className="text-caption text-neutral-600">{t("lessons")}</dt><dd className="text-h4 font-semibold">{r.lesson_percent ?? "—"}{r.lesson_percent !== null ? "\u00a0%" : ""}</dd></div>
            <div><dt className="text-caption text-neutral-600">{t("attendance")}</dt><dd className="text-h4 font-semibold">{r.attendance_percent ?? "—"}{r.attendance_percent !== null ? "\u00a0%" : ""}</dd></div>
            <div><dt className="text-caption text-neutral-600">{t("score")}</dt><dd className="text-h4 font-semibold">{r.score === null ? "—" : formatNumber(r.score, locale)}</dd></div>
            <div><dt className="text-caption text-neutral-600">{t("grade")}</dt><dd className="text-h4 font-semibold">{e.final_grade ?? r.grade ?? "—"}</dd></div>
          </dl>
          <p className="text-caption text-neutral-600">{r.eligible ? t("eligible") : t("notYet", { count: r.missing_assessments.length })}</p>
        </Panel>
      )}
      {data.course.objectives && (
        <Panel title={t("objectives")}><p className="whitespace-pre-line text-body-sm text-neutral-800">{data.course.objectives}</p></Panel>
      )}
      <Panel title={t("content")}>
        {data.modules.map((module) => {
          const lessons = data.lessons.filter((row) => row.module_id === module.id);
          if (lessons.length === 0) return null;
          return (
            <section key={module.id} className="flex flex-col gap-2">
              <h3 className="text-body font-semibold text-neutral-900">{module.title}</h3>
              {lessons.map((lesson) => {
                const done = data.done.has(lesson.id);
                const video = lesson.video_url ? embedUrl(lesson.video_url) : null;
                const files = data.resources.filter((row) => row.lesson_id === lesson.id);
                return (
                  <details key={lesson.id} className="rounded-md border border-neutral-200 p-3">
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-body-sm">
                      <span className="font-medium">{lesson.title}{lesson.duration_minutes ? <span className="text-caption text-neutral-600"> · {t("minutes", { count: lesson.duration_minutes })}</span> : null}</span>
                      {done && <Badge tone="success">{t("done")}</Badge>}
                    </summary>
                    <div className="mt-3 flex flex-col gap-3">
                      {video && (
                        <div className="aspect-video w-full overflow-hidden rounded-md bg-neutral-900">
                          <iframe src={video} title={lesson.title} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
                        </div>
                      )}
                      {lesson.video_url && !video && <a href={lesson.video_url} target="_blank" rel="noopener noreferrer" className="text-body-sm text-primary-700">{t("watch")}</a>}
                      {lesson.body && <p className="whitespace-pre-line text-body-sm text-neutral-800">{lesson.body}</p>}
                      {files.map((file) => <OpenAcademyFile key={file.id} kind="resource" id={file.id} label={`${file.title} (${a(`resourceKinds.${file.kind}`)})`} failedLabel={a("openFailed")} />)}
                      {active && (
                        <ActionForm action={markLesson.bind(null, e.id, lesson.id, !done)} labels={formLabels} submitLabel={done ? t("undo") : t("markDone")} variant={done ? "ghost" : "secondary"} connected />
                      )}
                    </div>
                  </details>
                );
              })}
            </section>
          );
        })}
        {data.lessons.length === 0 && <p className="text-body-sm text-neutral-600">{t("noLessons")}</p>}
        {data.resources.some((row) => !row.lesson_id) && (
          <div className="flex flex-col gap-1">
            <h3 className="text-body-sm font-semibold">{t("courseFiles")}</h3>
            {data.resources.filter((row) => !row.lesson_id).map((file) => <OpenAcademyFile key={file.id} kind="resource" id={file.id} label={`${file.title} (${a(`resourceKinds.${file.kind}`)})`} failedLabel={a("openFailed")} />)}
          </div>
        )}
      </Panel>
      {data.sessions.length > 0 && (
        <Panel title={t("sessions")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.sessions.map((row) => {
              const mark = data.attendance.get(row.id);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{row.topic}</span>
                    <span className="block text-caption text-neutral-600">{[a(`sessionKinds.${row.kind}`), time(row.starts_at), row.place].filter(Boolean).join(" · ")}</span>
                    {row.meeting_url && row.status === "scheduled" && <a href={row.meeting_url} target="_blank" rel="noopener noreferrer" className="text-caption text-primary-700">{a("classes.join")}</a>}
                    {row.recording_url && <a href={row.recording_url} target="_blank" rel="noopener noreferrer" className="ml-3 text-caption text-primary-700">{a("classes.recording")}</a>}
                  </span>
                  {row.status === "cancelled" ? <Badge tone="neutral">{a("sessionStatus.cancelled")}</Badge> : mark ? <Badge tone={mark === "absent" ? "danger" : mark === "present" ? "success" : "info"}>{a(`attendanceStatus.${mark}`)}</Badge> : null}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      <Panel title={t("assessments")}>
        {data.assessments.map((row) => {
          const mine = data.submissions.filter((s) => s.assessment_id === row.id);
          const inProgress = mine.some((s) => s.status === "in_progress");
          const used = mine.filter((s) => s.status !== "in_progress").length;
          return (
            <section key={row.id} className="flex flex-col gap-2 rounded-md border border-neutral-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-body-sm font-semibold">{row.title} <span className="font-normal text-neutral-600">· {a(`assessmentKinds.${row.kind}`)}</span></h3>
                <span className="text-caption text-neutral-600">{[t("weight", { weight: row.weight }), t("attempts", { used, max: row.max_attempts }), row.time_limit_minutes ? t("minutes", { count: row.time_limit_minutes }) : null, row.required ? t("required") : null].filter(Boolean).join(" · ")}</span>
              </div>
              {row.instructions && <p className="whitespace-pre-line text-body-sm text-neutral-800">{row.instructions}</p>}
              {mine.filter((s) => s.status !== "in_progress").map((s) => (
                <p key={s.id} className="text-caption text-neutral-700">
                  {t("attempt", { n: s.attempt })}: {s.status === "graded" ? t("scored", { score: formatNumber(Number(s.score), locale), max: formatNumber(Number(row.max_score), locale) }) : t("awaiting")}
                  {s.feedback ? ` — ${s.feedback}` : ""}
                </p>
              ))}
              {row.kind === "practical" ? <p className="text-caption text-neutral-600">{t("practical")}</p> : active && (inProgress || used < row.max_attempts) && (
                <TakeAssessment assessmentId={row.id} enrolmentId={e.id} studentId={e.student_id} kind={row.kind} fileAllowed={row.file_allowed} inProgress={inProgress} labels={take} />
              )}
            </section>
          );
        })}
        {data.assessments.length === 0 && <p className="text-body-sm text-neutral-600">{t("noAssessments")}</p>}
      </Panel>
      {data.announcements.length > 0 && (
        <Panel title={t("news")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.announcements.map((row) => (
              <li key={row.id} className="py-2"><span className="font-medium">{row.title}</span><span className="block whitespace-pre-line text-neutral-700">{row.body}</span><span className="text-caption text-neutral-600">{row.by_name}</span></li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { OpenAcademyFile, TakeAssessment, type TakeLabels } from "@/modules/academy/client";
import { LessonText } from "@/modules/academy/lesson-text";
import { nextLesson, percentOf } from "@/modules/academy/model";
import { loadLearning } from "@/modules/academy/queries";
import { courseArt, LessonDot, moduleParts, ProgressBar, StudentBand } from "@/modules/academy/student-ui";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.learn");
  return { title: t("title"), robots: { index: false } };
}

/** Inside one course: where to continue, the lessons in order, sessions, assessments and the student's own results. */
export default async function LearnPage({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const [{ enrolmentId }, church, locale, t, a] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("academy.learn"), getTranslations("academy")]);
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
  const art = courseArt(church, data.course.code);
  const lessonsDone = data.lessons.filter((row) => data.done.has(row.id)).length;
  const percent = percentOf(lessonsDone, data.lessons.length);
  const next = nextLesson(data.lessons, data.done);
  return (
    <>
      <StudentBand image={art.cover} back={{ href: "/me/academy", label: t("back") }} kicker={[data.klass?.title, data.instructors.join(", ")].filter(Boolean).join(" · ")} title={data.course.title}>
        {data.lessons.length > 0 && (
          <div className="flex w-full max-w-md flex-col gap-3">
            <ProgressBar percent={percent} label={t("progress")} light />
            <p className="text-body-sm text-white/90">{t("lessonsDone", { done: lessonsDone, total: data.lessons.length })}</p>
          </div>
        )}
        {next && active && (
          <Link href={`/me/academy/${e.id}/${next.id}`} className="student-go">
            {lessonsDone > 0 ? t("continue", { title: next.title }) : t("begin")}
          </Link>
        )}
      </StudentBand>
      <div className="student-column">
      {!active && <Notice tone={e.status === "completed" ? "success" : "info"}>{t("closed", { status: a(`enrolmentStatus.${e.status}`) })}</Notice>}
      {data.course.objectives && (
        <Panel title={t("objectives")}><LessonText text={data.course.objectives} reflect={t("reflect")} remember={t("remember")} /></Panel>
      )}
      <Panel title={t("content")}>
        <div className="flex flex-col divide-y divide-neutral-200">
          {data.modules.map((module, index) => {
            const lessons = data.lessons.filter((row) => row.module_id === module.id);
            if (lessons.length === 0) return null;
            const { number, name } = moduleParts(module.title);
            const image = art.module(index);
            const done = lessons.filter((row) => data.done.has(row.id)).length;
            return (
              <details key={module.id} className="student-unit" open={next ? lessons.some((row) => row.id === next.id) : index === 0}>
                <summary>
                  {image && <span className="student-unit__image"><Image src={image} alt="" fill sizes="8rem" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-lg font-bold tracking-tight text-neutral-900">{number && <b className="mr-2.5 font-extrabold text-brand">{number}</b>}{name}</span>
                    <span className="text-body-sm text-neutral-600">{t("lessonsDone", { done, total: lessons.length })}</span>
                  </span>
                  <span aria-hidden="true" className="student-unit__arrow">⌄</span>
                </summary>
                <ol className="flex flex-col pb-4">
                  {lessons.map((lesson) => (
                    <li key={lesson.id}>
                      <Link href={`/me/academy/${e.id}/${lesson.id}`} className="flex min-h-12 items-start gap-3 rounded-lg px-2 py-3 text-body text-neutral-900 hover:bg-neutral-100">
                        <LessonDot done={data.done.has(lesson.id)} current={lesson.id === next?.id} />
                        <span className={`min-w-0 flex-1 ${lesson.id === next?.id ? "font-bold" : ""}`}>
                          {lesson.title}
                          {data.done.has(lesson.id) && <span className="sr-only"> ({t("done")})</span>}
                          {(lesson.duration_minutes || lesson.kind !== "text") && (
                            <span className="block text-caption text-neutral-600">{[lesson.kind !== "text" ? a(`lessonKinds.${lesson.kind}`) : null, lesson.duration_minutes ? t("minutes", { count: lesson.duration_minutes }) : null].filter(Boolean).join(" · ")}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </details>
            );
          })}
        </div>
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
                    {row.meeting_url && row.status === "scheduled" && <a href={row.meeting_url} target="_blank" rel="noopener noreferrer" className="text-caption text-link">{a("classes.join")}</a>}
                    {row.recording_url && <a href={row.recording_url} target="_blank" rel="noopener noreferrer" className="ml-3 text-caption text-link">{a("classes.recording")}</a>}
                  </span>
                  {row.status === "cancelled" ? <Badge tone="neutral">{a("sessionStatus.cancelled")}</Badge> : mark ? <Badge tone={mark === "absent" ? "danger" : mark === "present" ? "success" : "info"}>{a(`attendanceStatus.${mark}`)}</Badge> : null}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      <div id="evaluations" className="scroll-mt-20">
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
      </div>
      {r && (
        <Panel title={t("results")} description={r.eligible ? t("eligible") : t("notYet", { count: r.missing_assessments.length })}>
          <dl className="grid grid-cols-2 gap-3 text-body-sm sm:grid-cols-4">
            <div><dt className="text-caption text-neutral-600">{t("lessons")}</dt><dd className="text-body-lg font-semibold">{r.lesson_percent ?? "—"}{r.lesson_percent !== null ? "\u00a0%" : ""}</dd></div>
            {r.sessions > 0 && <div><dt className="text-caption text-neutral-600">{t("attendance")}</dt><dd className="text-body-lg font-semibold">{r.attendance_percent ?? "—"}{r.attendance_percent !== null ? "\u00a0%" : ""}</dd></div>}
            <div><dt className="text-caption text-neutral-600">{t("score")}</dt><dd className="text-body-lg font-semibold">{r.score === null || !data.submissions.some((row) => row.status === "graded") ? "—" : `${formatNumber(r.score, locale)}\u00a0%`}</dd></div>
            <div><dt className="text-caption text-neutral-600">{t("needed")}</dt><dd className="text-body-lg font-semibold">{r.pass_mark}{"\u00a0%"}</dd></div>
          </dl>
        </Panel>
      )}
      {data.announcements.length > 0 && (
        <Panel title={t("news")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.announcements.map((row) => (
              <li key={row.id} className="py-2"><span className="font-medium">{row.title}</span><span className="block whitespace-pre-line text-neutral-700">{row.body}</span><span className="text-caption text-neutral-600">{row.by_name}</span></li>
            ))}
          </ul>
        </Panel>
      )}
      </div>
    </>
  );
}

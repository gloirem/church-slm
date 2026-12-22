import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { markLesson } from "@/modules/academy/actions";
import { OpenAcademyFile } from "@/modules/academy/client";
import { FinishLesson } from "@/modules/academy/finish-lesson";
import { LessonText } from "@/modules/academy/lesson-text";
import { embedUrl, percentOf } from "@/modules/academy/model";
import { loadLearning } from "@/modules/academy/queries";
import { ProgressBar } from "@/modules/academy/student-ui";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy.learn");
  return { title: t("lesson"), robots: { index: false } };
}

/** One lesson on its own page, with the way to the one before and the one after. */
export default async function LessonPage({ params }: { params: Promise<{ enrolmentId: string; lessonId: string }> }) {
  const [{ enrolmentId, lessonId }, church, t, a, formLabels] = await Promise.all([params, getCurrentChurch(), getTranslations("academy.learn"), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{a("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(enrolmentId).success || !UUID_SCHEMA.safeParse(lessonId).success) return <NoAccess />;
  const data = await loadLearning(access, enrolmentId);
  const index = data ? data.lessons.findIndex((row) => row.id === lessonId) : -1;
  if (!data?.course || index < 0) return <NoAccess />;
  const lesson = data.lessons[index];
  const before = data.lessons[index - 1];
  const after = data.lessons[index + 1];
  const course = `/me/academy/${enrolmentId}`;
  const done = data.done.has(lesson.id);
  const active = data.enrolment.status === "enrolled";
  const count = data.lessons.filter((row) => data.done.has(row.id)).length;
  const video = lesson.video_url ? embedUrl(lesson.video_url) : null;
  const files = data.resources.filter((row) => row.lesson_id === lesson.id);
  const last = after ? null : data.assessments.length > 0 ? `${course}#evaluations` : course;
  return (
    <>
      <nav className="flex flex-col gap-2">
        <Link href={course} className="flex min-h-11 w-fit items-center text-body-sm font-semibold text-link hover:underline">← {data.course.title}</Link>
        <div className="flex items-center gap-3">
          <ProgressBar percent={percentOf(count, data.lessons.length)} label={t("progress")} />
          <span className="shrink-0 text-body-sm text-neutral-600">{t("position", { n: index + 1, total: data.lessons.length })}</span>
        </div>
      </nav>
      <article className="flex flex-col gap-6 rounded-xl border border-neutral-200 bg-surface px-5 py-6 md:px-9 md:py-9">
        <header className="flex flex-col gap-2">
          <p className="text-body-sm text-neutral-600">{data.modules.find((row) => row.id === lesson.module_id)?.title}</p>
          <h1 className="text-h1 font-semibold text-balance text-neutral-900">{lesson.title}</h1>
          <div className="flex flex-wrap items-center gap-3">
            {lesson.duration_minutes && <span className="text-body-sm text-neutral-600">{t("minutes", { count: lesson.duration_minutes })}</span>}
            {done && <Badge tone="success" icon="check">{t("done")}</Badge>}
          </div>
        </header>
        {video && (
          <div className="aspect-video w-full overflow-hidden rounded-md bg-ink">
            <iframe src={video} title={lesson.title} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
          </div>
        )}
        {lesson.video_url && !video && <a href={lesson.video_url} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary")}>{t("watch")}</a>}
        {lesson.body && <LessonText text={lesson.body} reflect={t("reflect")} remember={t("remember")} />}
        {files.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            {files.map((file) => <OpenAcademyFile key={file.id} kind="resource" id={file.id} label={`${file.title} (${a(`resourceKinds.${file.kind}`)})`} failedLabel={a("openFailed")} />)}
          </div>
        )}
        {!lesson.body && !lesson.video_url && files.length === 0 && <p className="text-body text-neutral-600">{t("empty")}</p>}
      </article>
      <div className="flex flex-col gap-3">
        {active && !done ? (
          <FinishLesson enrolmentId={enrolmentId} lessonId={lesson.id} next={after ? `${course}/${after.id}` : (last ?? course)} label={after ? t("finishNext") : t("markDone")} failed={t("notSaved")} />
        ) : (
          <Link href={after ? `${course}/${after.id}` : (last ?? course)} className={buttonClasses("primary", "w-full")}>
            {after ? t("next") : data.assessments.length > 0 ? t("toAssessments") : t("toCourse")}
          </Link>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {before ? <Link href={`${course}/${before.id}`} className={buttonClasses("ghost")}>← {t("previous")}</Link> : <span />}
          {active && done && <ActionForm action={markLesson.bind(null, enrolmentId, lesson.id, false)} labels={formLabels} submitLabel={t("undo")} variant="ghost" connected quiet />}
          {active && !done && after && <Link href={`${course}/${after.id}`} className={buttonClasses("ghost")}>{t("skip")} →</Link>}
        </div>
      </div>
    </>
  );
}

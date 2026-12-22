import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { addQuestion, deleteAssessment, deleteLesson, deleteModule, deleteQuestion, deleteResource, saveAssessment, saveCourse, saveLesson, saveModule, saveResource } from "./actions";
import { FileUpload, OpenAcademyFile } from "./client";
import { ASSESSMENT_KINDS, CATALOGUE_STATUSES, LESSON_KINDS, QUESTION_KINDS } from "./model";
import type { loadCourse } from "./queries";
import { TONE } from "./views-admin";

type Data = NonNullable<Awaited<ReturnType<typeof loadCourse>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];

/** Course content: details (catalogue managers), modules, lessons, files, assessments and questions (also the course's instructors). */
export async function CourseEditor({ data, formLabels, canEditDetails }: { data: Data; formLabels: Labels; canEditDetails: boolean }) {
  const t = await getTranslations("academy");
  const c = data.course;
  const upload = { uploading: t("upload.uploading"), done: t("upload.done"), failed: t("upload.failed"), tooLarge: t("upload.tooLarge"), type: t("upload.type") };
  const lessonTitle = new Map(data.lessons.map((row) => [row.id, row.title]));
  return (
    <>
      {canEditDetails && (
        <Panel title={t("course.details")}>
          <ActionForm action={saveCourse.bind(null, c.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
            <div className="grid gap-3 md:grid-cols-3">
              <Select id="cd_school" name="school_id" label={t("fields.school")} defaultValue={c.school_id}>
                {data.schools.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
              <Input id="cd_code" name="code" label={t("fields.code")} defaultValue={c.code} maxLength={20} required />
              <Input id="cd_title" name="title" label={t("fields.title")} defaultValue={c.title} maxLength={160} required />
              <Input id="cd_hours" name="duration_hours" type="number" step="0.5" min={0.5} label={t("fields.hours")} defaultValue={c.duration_hours === null ? "" : String(c.duration_hours)} />
              <Input id="cd_pass" name="pass_mark" type="number" min={1} max={100} label={t("fields.passMark")} defaultValue={c.pass_mark === null ? "" : String(c.pass_mark)} />
              <Select id="cd_status" name="status" label={t("fields.status")} defaultValue={c.status}>
                {CATALOGUE_STATUSES.map((value) => <option key={value} value={value}>{t(`statuses.${value}`)}</option>)}
              </Select>
              <Input id="cd_lp" name="min_lesson_percent" type="number" min={0} max={100} label={t("fields.minLessons")} defaultValue={String(c.min_lesson_percent)} required />
              <Input id="cd_ap" name="min_attendance_percent" type="number" min={0} max={100} label={t("fields.minAttendance")} defaultValue={String(c.min_attendance_percent)} required />
            </div>
            <Textarea id="cd_desc" name="description" label={t("fields.description")} defaultValue={c.description ?? ""} maxLength={4000} rows={3} />
            <Textarea id="cd_obj" name="objectives" label={t("fields.objectives")} defaultValue={c.objectives ?? ""} maxLength={4000} rows={3} />
            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="open_to_external" defaultChecked={c.open_to_external} className="size-4" /> {t("fields.openExternal")}</label>
          </ActionForm>
        </Panel>
      )}

      <Panel title={t("course.content")} description={t("course.contentBody")}>
        {data.modules.map((module) => (
          <section key={module.id} className="flex flex-col gap-2 rounded-md border border-neutral-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-body font-semibold text-neutral-900">{module.sort_order}. {module.title}</h3>
              <ActionForm action={deleteModule.bind(null, module.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet confirm={t("course.deleteModuleConfirm")} />
            </div>
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.lessons.filter((lesson) => lesson.module_id === module.id).map((lesson) => (
                <li key={lesson.id} className="py-2">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                      <span>{lesson.sort_order}. {lesson.title} <span className="text-caption text-neutral-600">· {t(`lessonKinds.${lesson.kind}`)}</span></span>
                      <Badge tone={lesson.published ? "success" : "neutral"}>{lesson.published ? t("course.published") : t("course.draft")}</Badge>
                    </summary>
                    <ActionForm action={saveLesson.bind(null, c.id, lesson.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected>
                      <LessonFields t={t} modules={data.modules} lesson={lesson} />
                    </ActionForm>
                    <ActionForm action={deleteLesson.bind(null, lesson.id)} labels={formLabels} submitLabel={t("course.deleteLesson")} variant="ghost" connected quiet confirm={t("course.deleteLessonConfirm")} />
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {data.modules.length > 0 && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("course.addLesson")}</summary>
            <ActionForm action={saveLesson.bind(null, c.id, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
              <LessonFields t={t} modules={data.modules} lesson={null} />
            </ActionForm>
          </details>
        )}
        <details>
          <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("course.addModule")}</summary>
          <ActionForm action={saveModule.bind(null, c.id, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input id="md_title" name="title" label={t("fields.title")} maxLength={160} required />
              <Input id="md_order" name="sort_order" type="number" min={1} max={999} defaultValue={String((data.modules.length + 1) * 10)} label={t("fields.order")} required />
            </div>
          </ActionForm>
        </details>
      </Panel>

      <Panel title={t("course.files")} description={t("course.filesBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.resources.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{row.title}</span>
                <span className="block text-caption text-neutral-600">{[t(`resourceKinds.${row.kind}`), row.lesson_id ? lessonTitle.get(row.lesson_id) : t("course.wholeCourse"), row.size_bytes ? `${Math.max(1, Math.round(row.size_bytes / 1024))}\u00a0Ko` : null, row.uploaded_by_name].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="flex items-center gap-3">
                <OpenAcademyFile kind="resource" id={row.id} label={t("open")} failedLabel={t("openFailed")} />
                <ActionForm action={deleteResource.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet confirm={t("course.deleteFileConfirm")} />
              </span>
            </li>
          ))}
          {data.resources.length === 0 && <li className="py-2 text-neutral-600">{t("course.noFiles")}</li>}
        </ul>
        <ActionForm action={saveResource.bind(null, c.id)} labels={formLabels} submitLabel={t("course.saveFile")} variant="secondary" connected resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input id="rs_title" name="title" label={t("fields.title")} maxLength={160} required />
            <Select id="rs_lesson" name="lesson_id" label={t("course.forLesson")} defaultValue="">
              <option value="">{t("course.wholeCourse")}</option>
              {data.lessons.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
            </Select>
          </div>
          <FileUpload target={{ course: c.id }} accept="application/pdf,audio/mpeg,audio/mp4,audio/x-m4a,audio/ogg,image/jpeg,image/png,image/webp" label={t("course.file")} labels={upload} required />
          <p className="text-caption text-neutral-600">{t("course.videoNote")}</p>
        </ActionForm>
      </Panel>

      <Panel title={t("course.assessments")} description={t("course.assessmentsBody")}>
        {data.assessments.map((a) => (
          <details key={a.id} className="rounded-md border border-neutral-200 p-3">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-body-sm">
              <span><span className="font-medium">{a.title}</span> <span className="text-caption text-neutral-600">· {t(`assessmentKinds.${a.kind}`)} · {t("course.weightOf", { weight: a.weight, max: Number(a.max_score) })}</span></span>
              <Badge tone={a.published ? "success" : "neutral"}>{a.published ? t("course.published") : t("course.draft")}</Badge>
            </summary>
            <ActionForm action={saveAssessment.bind(null, c.id, a.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected>
              <AssessmentFields t={t} modules={data.modules} assessment={a} />
            </ActionForm>
            {(a.kind === "quiz" || a.kind === "exam") && (
              <div className="mt-2 flex flex-col gap-2">
                <h4 className="text-body-sm font-semibold">{t("course.questions")}</h4>
                <ol className="flex flex-col gap-2 text-body-sm">
                  {data.questions.filter((q) => q.assessment_id === a.id).map((q) => {
                    const options = Array.isArray(q.options) ? (q.options as { id: string; text: string }[]) : [];
                    const key = Array.isArray(q.answer_key) ? (q.answer_key as string[]) : [];
                    return (
                      <li key={q.id} className="rounded-md bg-neutral-50 p-2">
                        <div className="flex items-start justify-between gap-2">
                          <span>{q.sort_order}. {q.prompt} <span className="text-caption text-neutral-600">({t(`questionKinds.${q.kind}`)}, {t("course.points", { count: Number(q.points) })})</span></span>
                          <ActionForm action={deleteQuestion.bind(null, q.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
                        </div>
                        {options.length > 0 && <ul className="ml-4 list-disc">{options.map((o) => <li key={o.id} className={key.includes(o.id) ? "font-semibold text-success-ink" : ""}>{o.text}</li>)}</ul>}
                        {q.kind === "short" && <p className="text-caption text-neutral-700">{t("course.accepted")} {key.join(" · ")}</p>}
                      </li>
                    );
                  })}
                </ol>
                <ActionForm action={addQuestion.bind(null, a.id)} labels={formLabels} submitLabel={t("course.addQuestion")} variant="secondary" connected resetOnSuccess>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Select id={`qk_${a.id}`} name="kind" label={t("course.questionKind")} defaultValue="single">
                      {QUESTION_KINDS.map((value) => <option key={value} value={value}>{t(`questionKinds.${value}`)}</option>)}
                    </Select>
                    <Input id={`qp_${a.id}`} name="points" inputMode="decimal" label={t("course.pointsLabel")} defaultValue="1" required />
                    <Input id={`qo_${a.id}`} name="sort_order" type="number" min={1} max={999} label={t("fields.order")} defaultValue={String((data.questions.filter((q) => q.assessment_id === a.id).length + 1) * 10)} required />
                  </div>
                  <Textarea id={`qq_${a.id}`} name="prompt" label={t("course.prompt")} maxLength={3000} rows={2} required />
                  <Textarea id={`qopt_${a.id}`} name="options" label={t("course.options")} helper={t("course.optionsHelp")} maxLength={4000} rows={4} />
                  <Textarea id={`qa_${a.id}`} name="answers" label={t("course.answers")} helper={t("course.answersHelp")} maxLength={1000} rows={2} />
                </ActionForm>
              </div>
            )}
            <ActionForm action={deleteAssessment.bind(null, a.id)} labels={formLabels} submitLabel={t("course.deleteAssessment")} variant="ghost" connected quiet confirm={t("course.deleteAssessmentConfirm")} />
          </details>
        ))}
        <details>
          <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("course.addAssessment")}</summary>
          <ActionForm action={saveAssessment.bind(null, c.id, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
            <AssessmentFields t={t} modules={data.modules} assessment={null} />
          </ActionForm>
        </details>
        <p className="text-caption text-neutral-600">{t("course.weightNote", { total: data.assessments.reduce((sum, row) => sum + row.weight, 0) })}</p>
      </Panel>
      <p className="text-caption text-neutral-600"><Badge tone={TONE[c.status]}>{t(`statuses.${c.status}`)}</Badge></p>
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"academy">>>;
function LessonFields({ t, modules, lesson }: { t: T; modules: Data["modules"]; lesson: Data["lessons"][number] | null }) {
  const id = lesson?.id ?? "new";
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Select id={`ls_m_${id}`} name="module_id" label={t("course.module")} defaultValue={lesson?.module_id ?? modules[0]?.id}>
          {modules.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
        </Select>
        <Input id={`ls_t_${id}`} name="title" label={t("fields.title")} defaultValue={lesson?.title ?? ""} maxLength={160} required />
        <Select id={`ls_k_${id}`} name="kind" label={t("course.lessonKind")} defaultValue={lesson?.kind ?? "text"}>
          {LESSON_KINDS.map((value) => <option key={value} value={value}>{t(`lessonKinds.${value}`)}</option>)}
        </Select>
        <Input id={`ls_v_${id}`} name="video_url" type="url" label={t("course.videoUrl")} defaultValue={lesson?.video_url ?? ""} placeholder="https://www.youtube.com/watch?v=…" maxLength={500} />
        <Input id={`ls_d_${id}`} name="duration_minutes" type="number" min={1} max={600} label={t("course.minutes")} defaultValue={lesson?.duration_minutes ? String(lesson.duration_minutes) : ""} />
        <Input id={`ls_o_${id}`} name="sort_order" type="number" min={1} max={999} label={t("fields.order")} defaultValue={String(lesson?.sort_order ?? 10)} required />
      </div>
      <Textarea id={`ls_b_${id}`} name="body" label={t("course.body")} defaultValue={lesson?.body ?? ""} maxLength={20000} rows={10} helper={t("course.bodyHelp")} />
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="published" defaultChecked={lesson?.published ?? false} className="size-4" /> {t("course.publish")}</label>
    </>
  );
}
function AssessmentFields({ t, modules, assessment }: { t: T; modules: Data["modules"]; assessment: Data["assessments"][number] | null }) {
  const id = assessment?.id ?? "new";
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Select id={`as_k_${id}`} name="kind" label={t("course.assessmentKind")} defaultValue={assessment?.kind ?? "quiz"}>
          {ASSESSMENT_KINDS.map((value) => <option key={value} value={value}>{t(`assessmentKinds.${value}`)}</option>)}
        </Select>
        <Input id={`as_t_${id}`} name="title" label={t("fields.title")} defaultValue={assessment?.title ?? ""} maxLength={160} required />
        <Select id={`as_m_${id}`} name="module_id" label={t("course.module")} defaultValue={assessment?.module_id ?? ""}>
          <option value="">{t("course.wholeCourse")}</option>
          {modules.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
        </Select>
        <Input id={`as_x_${id}`} name="max_score" inputMode="decimal" label={t("course.maxScore")} defaultValue={String(assessment?.max_score ?? 100)} required />
        <Input id={`as_w_${id}`} name="weight" type="number" min={0} max={100} label={t("course.weight")} defaultValue={String(assessment?.weight ?? 0)} required />
        <Input id={`as_a_${id}`} name="max_attempts" type="number" min={1} max={10} label={t("course.attempts")} defaultValue={String(assessment?.max_attempts ?? 1)} required />
        <Select id={`as_r_${id}`} name="retake_rule" label={t("course.retakeRule")} defaultValue={assessment?.retake_rule ?? "best"}>
          <option value="best">{t("course.best")}</option>
          <option value="last">{t("course.last")}</option>
        </Select>
        <Input id={`as_l_${id}`} name="time_limit_minutes" type="number" min={1} max={600} label={t("course.timeLimit")} defaultValue={assessment?.time_limit_minutes ? String(assessment.time_limit_minutes) : ""} />
      </div>
      <Textarea id={`as_i_${id}`} name="instructions" label={t("course.instructions")} defaultValue={assessment?.instructions ?? ""} maxLength={6000} rows={3} />
      <div className="flex flex-wrap gap-4 text-body-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="file_allowed" defaultChecked={assessment?.file_allowed ?? false} className="size-4" /> {t("course.fileAllowed")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="required" defaultChecked={assessment?.required ?? true} className="size-4" /> {t("course.requiredAssessment")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="published" defaultChecked={assessment?.published ?? false} className="size-4" /> {t("course.publish")}</label>
      </div>
    </>
  );
}

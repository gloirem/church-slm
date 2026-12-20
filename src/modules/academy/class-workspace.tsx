import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import {
  assignInstructor,
  completeEnrolment,
  decideEnrolment,
  deleteAnnouncement,
  enrolStudent,
  gradeSubmission,
  postAnnouncement,
  recordAttendance,
  recordPractical,
  removeInstructor,
  saveClass,
  saveSession,
  withdrawEnrolment,
} from "./actions";
import { OpenAcademyFile } from "./client";
import { ATTENDANCE_STATUSES, SESSION_KINDS, SESSION_STATUSES } from "./model";
import type { loadClass } from "./queries";
import { ClassFields, TONE } from "./views-admin";

type Data = NonNullable<Awaited<ReturnType<typeof loadClass>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];

/**
 * One class. Staff who manage the class's branch see every tool; an assigned
 * instructor sees teaching tools only. The database checks every action again.
 */
export async function ClassWorkspace({
  data,
  locale,
  timeZone,
  formLabels,
  canManage,
  canGrade,
  isLead,
  courses,
  branches,
  candidates,
  courseHref,
}: {
  data: Data;
  locale: Locale;
  timeZone: string;
  formLabels: Labels;
  canManage: boolean;
  canGrade: boolean;
  isLead: boolean;
  courses: { id: string; code: string; title: string }[];
  branches: { id: string; name: string }[];
  candidates: { id: string; name: string }[];
  courseHref: string;
}) {
  const t = await getTranslations("academy");
  const k = data.klass;
  const day = (value: string) => formatDayAndMonth(value, locale);
  const time = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value));
  const name = (studentId: string) => data.studentName.get(studentId) ?? "—";
  const enrolmentStudent = new Map(data.enrolments.map((row) => [row.id, row.student_id]));
  const active = data.enrolments.filter((row) => row.status === "enrolled");
  const requests = data.enrolments.filter((row) => row.status === "requested");
  const instructorName = new Map(data.instructors.map((row) => [row.id, `${row.first_name} ${row.last_name}`]));
  const assessmentTitle = new Map(data.assessments.map((row) => [row.id, row]));
  const toGrade = data.submissions.filter((row) => row.status === "submitted");
  const report = data.report?.students ?? [];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-700">
        <Badge tone={TONE[k.status]}>{t(`classStatus.${k.status}`)}</Badge>
        <span>{[data.course ? `${data.course.code} · ${data.course.title}` : null, t(`paces.${k.pace}`), t(`deliveries.${k.delivery}`), k.place, k.starts_on ? day(k.starts_on) : null].filter(Boolean).join(" · ")}</span>
        {k.meeting_url && <a href={k.meeting_url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary-700">{t("classes.join")}</a>}
        <Link href={courseHref} className="font-medium text-primary-700">{t("classes.content")}</Link>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("classes.students", { count: active.length })} description={data.course ? t("classes.rules", { pass: data.course.pass_mark ?? "—", lessons: data.course.min_lesson_percent, attendance: data.course.min_attendance_percent }) : undefined}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {report.map((row) => {
              const enrolment = data.enrolments.find((e) => e.id === row.enrolment_id);
              return (
                <li key={row.enrolment_id} className="flex flex-col gap-1 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {canManage ? <Link href={`/app/academy/students/${row.student_id}`} className="font-medium text-primary-700">{name(row.student_id)}</Link> : <span className="font-medium">{name(row.student_id)}</span>}
                    <Badge tone={TONE[row.status]}>{t(`enrolmentStatus.${row.status}`)}</Badge>
                  </div>
                  <span className="text-caption text-neutral-700">
                    {t("classes.progressLine", { lessons: row.lesson_percent ?? "—", attendance: row.attendance_percent ?? "—", score: row.score === null ? "—" : formatNumber(row.score, locale), grade: row.grade ?? "—" })}
                    {row.missing_assessments.length > 0 ? ` · ${t("classes.missing", { count: row.missing_assessments.length })}` : ""}
                  </span>
                  {enrolment?.override_note && <span className="text-caption text-neutral-600">{enrolment.override_note}</span>}
                  {row.status === "enrolled" && (canManage || isLead) && (
                    <details>
                      <summary className="cursor-pointer text-caption text-primary-700">{row.eligible ? t("classes.complete") : t("classes.completeAnyway")}</summary>
                      <ActionForm action={completeEnrolment.bind(null, row.enrolment_id)} labels={formLabels} submitLabel={t("classes.record")} variant="secondary" connected>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Select id={`co_${row.enrolment_id}`} name="decision" label={t("classes.decision")} defaultValue={row.eligible ? "completed" : "failed"}>
                            <option value="completed">{t("enrolmentStatus.completed")}</option>
                            <option value="failed">{t("enrolmentStatus.failed")}</option>
                          </Select>
                          <Input id={`cn_${row.enrolment_id}`} name="note" label={row.eligible ? t("fields.note") : t("classes.reasonRequired")} maxLength={500} />
                        </div>
                      </ActionForm>
                    </details>
                  )}
                  {row.status === "enrolled" && canManage && (
                    <ActionForm action={withdrawEnrolment.bind(null, row.enrolment_id)} labels={formLabels} submitLabel={t("classes.withdraw")} variant="ghost" connected quiet confirm={t("classes.withdrawConfirm")} />
                  )}
                </li>
              );
            })}
            {report.length === 0 && <li className="py-2 text-neutral-600">{t("classes.noStudents")}</li>}
          </ul>
          {canManage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("classes.enrol")}</summary>
              <ActionForm action={enrolStudent.bind(null, k.id)} labels={formLabels} submitLabel={t("classes.enrolSubmit")} variant="secondary" connected resetOnSuccess>
                <Select id="en_student" name="student_id" label={t("classes.student")} defaultValue={candidates[0]?.id}>
                  {candidates.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </Select>
                <Input id="en_override" name="override" label={t("classes.override")} maxLength={500} />
                <p className="text-caption text-neutral-600">{t("classes.enrolNote")}</p>
              </ActionForm>
            </details>
          )}
        </Panel>

        <Panel title={t("classes.requests", { count: requests.length })}>
          {requests.length === 0 ? <p className="text-body-sm text-neutral-600">{t("classes.noRequests")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {requests.map((row) => (
                <li key={row.id} className="flex flex-col gap-2 py-2">
                  <span className="font-medium">{name(row.student_id)}</span>
                  {canManage && (
                    <ActionForm action={decideEnrolment.bind(null, row.id)} labels={formLabels} submitLabel={t("classes.record")} variant="secondary" connected>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Select id={`rq_${row.id}`} name="decision" label={t("classes.decision")} defaultValue="enrolled">
                          <option value="enrolled">{t("classes.admit")}</option>
                          <option value="declined">{t("classes.declineRequest")}</option>
                        </Select>
                        <Input id={`rn_${row.id}`} name="note" label={t("classes.override")} maxLength={500} />
                      </div>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
          <h3 className="text-body-sm font-semibold text-neutral-900">{t("classes.instructors")}</h3>
          <ul className="flex flex-col gap-1 text-body-sm">
            {data.assigned.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-2">
                <span>{instructorName.get(row.instructor_id) ?? "—"} · {t(`roles.${row.role}`)}{row.can_grade ? ` · ${t("classes.grades")}` : ""}</span>
                {canManage && <ActionForm action={removeInstructor.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
              </li>
            ))}
            {data.assigned.length === 0 && <li className="text-neutral-600">{t("classes.noInstructor")}</li>}
          </ul>
          {canManage && (
            <ActionForm action={assignInstructor.bind(null, k.id)} labels={formLabels} submitLabel={t("classes.assign")} variant="ghost" connected resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-3">
                <Select id="ai_instr" name="instructor_id" label={t("classes.instructor")} defaultValue="">
                  <option value="" disabled>—</option>
                  {data.instructors.filter((row) => row.status === "approved" && (row.kind === "central" || row.branch_id === k.branch_id)).map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name} · {t(`instructorKinds.${row.kind}`)}</option>)}
                </Select>
                <Select id="ai_role" name="role" label={t("classes.role")} defaultValue="lead">
                  <option value="lead">{t("roles.lead")}</option>
                  <option value="assistant">{t("roles.assistant")}</option>
                </Select>
                <label className="flex items-center gap-2 self-end text-body-sm"><input type="checkbox" name="can_grade" defaultChecked className="size-4" /> {t("classes.canGrade")}</label>
              </div>
            </ActionForm>
          )}
        </Panel>
      </div>

      <Panel title={t("classes.sessions")} description={t("classes.sessionsBody")}>
        {data.sessions.map((session) => {
          const marks = new Map(data.attendance.filter((row) => row.session_id === session.id).map((row) => [row.enrolment_id, row.status]));
          return (
            <details key={session.id} className="rounded-md border border-neutral-200 p-3">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-body-sm">
                <span><span className="font-medium">{session.topic}</span> <span className="text-caption text-neutral-600">· {t(`sessionKinds.${session.kind}`)} · {time(session.starts_at)}</span></span>
                <Badge tone={session.status === "held" ? "success" : session.status === "cancelled" ? "neutral" : "info"}>{t(`sessionStatus.${session.status}`)}{session.status === "held" ? ` · ${marks.size}/${active.length + data.enrolments.filter((e) => e.status === "completed" || e.status === "failed").length}` : ""}</Badge>
              </summary>
              {session.meeting_url && <p className="text-body-sm"><a href={session.meeting_url} target="_blank" rel="noopener noreferrer" className="text-primary-700">{t("classes.join")}</a></p>}
              {session.recording_url && <p className="text-body-sm"><a href={session.recording_url} target="_blank" rel="noopener noreferrer" className="text-primary-700">{t("classes.recording")}</a></p>}
              {session.kind !== "recorded" && session.status !== "cancelled" && data.enrolments.some((e) => e.status !== "requested" && e.status !== "declined" && e.status !== "withdrawn") && (
                <ActionForm action={recordAttendance.bind(null, session.id)} labels={formLabels} submitLabel={t("classes.saveAttendance")} variant="secondary" connected>
                  <table className="w-full text-body-sm">
                    <tbody>
                      {data.enrolments.filter((e) => e.status === "enrolled" || e.status === "completed" || e.status === "failed").map((e) => (
                        <tr key={e.id} className="border-b border-neutral-200 last:border-0">
                          <td className="py-1 pr-2">{name(e.student_id)}</td>
                          <td className="py-1">
                            <span className="flex flex-wrap gap-3">
                              {ATTENDANCE_STATUSES.map((status) => (
                                <label key={status} className="flex items-center gap-1">
                                  <input type="radio" name={`status_${e.id}`} value={status} defaultChecked={(marks.get(e.id) ?? "present") === status} className="size-4" /> {t(`attendanceStatus.${status}`)}
                                </label>
                              ))}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ActionForm>
              )}
              <details>
                <summary className="cursor-pointer text-caption text-primary-700">{t("edit")}</summary>
                <ActionForm action={saveSession.bind(null, k.id, session.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected>
                  <SessionFields t={t} session={session} timeZone={timeZone} />
                </ActionForm>
              </details>
            </details>
          );
        })}
        {data.sessions.length === 0 && <p className="text-body-sm text-neutral-600">{t("classes.noSessions")}</p>}
        <details>
          <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("classes.addSession")}</summary>
          <ActionForm action={saveSession.bind(null, k.id, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
            <SessionFields t={t} session={null} timeZone={timeZone} />
          </ActionForm>
        </details>
      </Panel>

      <Panel title={t("classes.grading", { count: toGrade.length })} description={t("classes.gradingBody")}>
        {!canGrade && <Notice tone="info">{t("classes.noGrading")}</Notice>}
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.submissions.slice(0, 80).map((row) => {
            const assessment = assessmentTitle.get(row.assessment_id);
            const student = enrolmentStudent.get(row.enrolment_id);
            return (
              <li key={row.id} className="flex flex-col gap-2 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium">{student ? name(student) : "—"}</span> · {assessment?.title ?? "—"} <span className="text-caption text-neutral-600">({t("classes.attempt", { n: row.attempt })}{row.submitted_at ? ` · ${time(row.submitted_at)}` : ""})</span>
                  </span>
                  <Badge tone={row.status === "graded" ? "success" : "warning"}>{row.status === "graded" ? `${formatNumber(Number(row.score), locale)}/${formatNumber(Number(assessment?.max_score ?? 0), locale)}` : t("classes.toGrade")}</Badge>
                </div>
                {row.text_answer && <p className="max-h-48 overflow-y-auto whitespace-pre-line rounded-md bg-neutral-50 p-2 text-neutral-800">{row.text_answer}</p>}
                {row.answers && typeof row.answers === "object" && Object.keys(row.answers).length > 0 && row.auto_score !== null && <p className="text-caption text-neutral-600">{t("classes.autoScore", { score: formatNumber(Number(row.auto_score), locale) })}</p>}
                {row.file_path && <OpenAcademyFile kind="submission" id={row.id} label={t("classes.openWork")} failedLabel={t("openFailed")} />}
                {row.feedback && <p className="text-caption text-neutral-700">{row.feedback}</p>}
                {canGrade && row.status === "submitted" && (
                  <ActionForm action={gradeSubmission.bind(null, row.id)} labels={formLabels} submitLabel={t("classes.grade")} variant="secondary" connected>
                    <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
                      <Input id={`gs_${row.id}`} name="score" inputMode="decimal" label={t("classes.score", { max: Number(assessment?.max_score ?? 0) })} required />
                      <Input id={`gf_${row.id}`} name="feedback" label={t("classes.feedback")} maxLength={4000} />
                    </div>
                  </ActionForm>
                )}
              </li>
            );
          })}
          {data.submissions.length === 0 && <li className="py-2 text-neutral-600">{t("classes.noSubmissions")}</li>}
        </ul>
        {canGrade && data.assessments.some((a) => a.kind === "practical") && active.length > 0 && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("classes.recordPractical")}</summary>
            {data.assessments.filter((a) => a.kind === "practical").map((a) => (
              <div key={a.id} className="flex flex-col gap-2">
                <h4 className="text-body-sm font-semibold">{a.title}</h4>
                {active.map((e) => (
                  <ActionForm key={e.id} action={recordPractical.bind(null, a.id, e.id)} labels={formLabels} submitLabel={t("classes.grade")} variant="ghost" connected resetOnSuccess>
                    <div className="grid gap-3 sm:grid-cols-[1fr_8rem_2fr] sm:items-end">
                      <span className="text-body-sm">{name(e.student_id)}</span>
                      <Input id={`pr_${a.id}_${e.id}`} name="score" inputMode="decimal" label={t("classes.score", { max: Number(a.max_score) })} required />
                      <Input id={`pf_${a.id}_${e.id}`} name="feedback" label={t("classes.feedback")} maxLength={4000} />
                    </div>
                  </ActionForm>
                ))}
              </div>
            ))}
          </details>
        )}
      </Panel>

      <Panel title={t("announce.class")} description={t("announce.classBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.announcements.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <span><span className="font-medium">{row.title}</span><span className="block whitespace-pre-line text-neutral-700">{row.body}</span><span className="text-caption text-neutral-600">{row.by_name} · {day(row.created_at.slice(0, 10))}</span></span>
              <ActionForm action={deleteAnnouncement.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
            </li>
          ))}
        </ul>
        <ActionForm action={postAnnouncement.bind(null, k.id)} labels={formLabels} submitLabel={t("announce.post")} variant="secondary" connected resetOnSuccess>
          <Input id="ca_title" name="title" label={t("fields.title")} maxLength={160} required />
          <Textarea id="ca_body" name="body" label={t("announce.body")} maxLength={4000} rows={3} required />
        </ActionForm>
      </Panel>

      {canManage && (
        <Panel title={t("classes.settings")}>
          <ActionForm action={saveClass.bind(null, k.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
            <ClassFields t={t} courses={courses} branches={branches} klass={k} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"academy">>>;
function SessionFields({ t, session, timeZone }: { t: T; session: Data["sessions"][number] | null; timeZone: string }) {
  const id = session?.id ?? "new";
  const local = session
    ? new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(session.starts_at)).replace(" ", "T")
    : "";
  const minutes = session?.ends_at ? Math.round((new Date(session.ends_at).getTime() - new Date(session.starts_at).getTime()) / 60000) : null;
  return (
    <>
      <input type="hidden" name="time_zone" value={timeZone} />
      <div className="grid gap-3 md:grid-cols-3">
        <Input id={`ss_t_${id}`} name="topic" label={t("classes.topic")} defaultValue={session?.topic ?? ""} maxLength={200} required />
        <Select id={`ss_k_${id}`} name="kind" label={t("classes.sessionKind")} defaultValue={session?.kind ?? "physical"}>
          {SESSION_KINDS.map((value) => <option key={value} value={value}>{t(`sessionKinds.${value}`)}</option>)}
        </Select>
        <Select id={`ss_s_${id}`} name="status" label={t("fields.status")} defaultValue={session?.status ?? "scheduled"}>
          {SESSION_STATUSES.map((value) => <option key={value} value={value}>{t(`sessionStatus.${value}`)}</option>)}
        </Select>
        <Input id={`ss_d_${id}`} name="starts_at" type="datetime-local" label={t("classes.when")} defaultValue={local} required />
        <Input id={`ss_m_${id}`} name="duration_minutes" type="number" min={5} max={600} label={t("classes.duration")} defaultValue={minutes ? String(minutes) : "120"} />
        <Input id={`ss_p_${id}`} name="place" label={t("classes.place")} defaultValue={session?.place ?? ""} maxLength={200} />
        <Input id={`ss_u_${id}`} name="meeting_url" type="url" label={t("classes.meetingUrl")} defaultValue={session?.meeting_url ?? ""} placeholder="https://" maxLength={500} />
        <Input id={`ss_r_${id}`} name="recording_url" type="url" label={t("classes.recordingUrl")} defaultValue={session?.recording_url ?? ""} placeholder="https://" maxLength={500} />
      </div>
    </>
  );
}

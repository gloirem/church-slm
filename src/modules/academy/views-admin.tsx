import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import {
  addFee,
  addInstructor,
  addPrerequisite,
  addProgrammeCourse,
  decideApplication,
  issueCertificate,
  registerStudent,
  removePrerequisite,
  removeProgrammeCourse,
  saveAcademySettings,
  saveClass,
  saveCourse,
  saveProgramme,
  saveSchool,
  saveSignatory,
  setFeeActive,
  saveInstructor,
  setInstructorStatus,
  setUpAcademy,
  postAnnouncement,
  deleteAnnouncement,
} from "./actions";
import { AcademyInvite, FileUpload, OpenAcademyFile } from "./client";
import { StudentAccess } from "./student-access";
import { CATALOGUE_STATUSES, CLASS_STATUSES, CURRENCIES, DELIVERIES, FEE_KINDS, PACES } from "./model";
import type { loadAcademy } from "./queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Data = NonNullable<Awaited<ReturnType<typeof loadAcademy>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
export interface AcademyView {
  access: MembersAccess;
  data: Data;
  locale: Locale;
  today: string;
  formLabels: Labels;
  query: Record<string, string | string[] | undefined>;
}
export const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  draft: "neutral", published: "success", archived: "neutral", planned: "neutral", open: "success", running: "info", closed: "neutral", cancelled: "neutral",
  requested: "warning", enrolled: "info", completed: "success", failed: "danger", withdrawn: "neutral", declined: "neutral",
  active: "success", suspended: "warning", graduated: "info", pending: "warning", approved: "success", retired: "neutral",
  submitted: "warning", accepted: "success", valid: "success", revoked: "danger", superseded: "neutral", validated: "success", rejected: "danger",
};
const str = (value: unknown) => (typeof value === "string" ? value : "");

async function uploadLabels() {
  const t = await getTranslations("academy");
  return { uploading: t("upload.uploading"), done: t("upload.done"), failed: t("upload.failed"), tooLarge: t("upload.tooLarge"), type: t("upload.type") };
}
export async function inviteLabels() {
  const t = await getTranslations("academy");
  return {
    email: t("invite.email"), send: t("invite.send"), renew: t("invite.renew"), pending: t.raw("invite.pending") as string, linkTitle: t("invite.linkTitle"), linkBody: t.raw("invite.linkBody") as string,
    copy: t("invite.copy"), copied: t("invite.copied"), byEmail: t("invite.byEmail"), emailed: t.raw("invite.emailed") as string, emailFailed: t("invite.emailFailed"),
    errors: { failed: t("invite.errors.failed"), emailInvalid: t("invite.errors.emailInvalid"), notAllowed: t("invite.errors.notAllowed"), invalid: t("invite.errors.invalid"), rule: t("invite.errors.rule") },
  };
}

/** Labels of the "Lien d'accès" button. */
export async function accessLabels() {
  const t = await getTranslations("academy.accessLink");
  const g = await getTranslations("administration.accounts.login");
  return {
    phone: t("phone"), create: t("create"), renew: t("renew"), ready: t("ready"), message: t("message"), passwordMessage: t("passwordMessage"),
    share: { field: g("field"), copy: g("copy"), copied: g("copied"), whatsapp: g("whatsapp") },
    errors: { failed: t("errors.failed"), notAllowed: t("errors.notAllowed"), phoneInvalid: t("errors.phoneInvalid"), phoneTaken: t("errors.phoneTaken"), rule: t("errors.rule"), duplicate: t("errors.phoneTaken") },
  };
}

export async function OverviewView({ data, locale, formLabels, access }: AcademyView) {
  const t = await getTranslations("academy");
  const d = data.dashboard;
  const n = (value: number | null | undefined) => (value === null || value === undefined ? "—" : formatNumber(value, locale));
  if (!data.settings) {
    return (
      <Panel title={t("setup.title")} description={t("setup.body")}>
        {access.can("academy.manage") ? <ActionForm action={setUpAcademy} labels={formLabels} submitLabel={t("setup.submit")} connected quiet /> : <p className="text-body-sm">{t("setup.ask")}</p>}
      </Panel>
    );
  }
  if (!d) return <Notice tone="info">{t("overview.none")}</Notice>;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-6 [&>*]:min-w-0">
        <Kpi label={t("kpi.students")} value={n(d.students)} note={t("kpi.external", { count: d.external })} />
        <Kpi label={t("kpi.enrolled")} value={n(d.enrolled)} note={d.requests_waiting ? t("kpi.requests", { count: d.requests_waiting }) : undefined} tone={d.requests_waiting ? "warn" : "neutral"} />
        <Kpi label={t("kpi.completed")} value={n(d.completed_year)} note={t("kpi.failed", { count: d.failed_year })} />
        <Kpi label={t("kpi.score")} value={d.average_score === null ? "—" : `${n(d.average_score)}\u00a0%`} note={d.average_attendance === null ? undefined : t("kpi.attendance", { value: d.average_attendance })} />
        <Kpi label={t("kpi.toGrade")} value={n(d.to_grade)} tone={d.to_grade ? "warn" : "good"} />
        <Kpi label={t("kpi.certificates")} value={n(d.certificates_year)} note={d.applications_waiting ? t("kpi.applications", { count: d.applications_waiting }) : undefined} tone={d.applications_waiting ? "warn" : "neutral"} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("overview.bySchool")}>
          <HBars rows={d.by_school.map((row) => ({ label: row.school, value: row.enrolled + row.completed, hint: t("overview.schoolHint", { enrolled: row.enrolled, completed: row.completed }) }))} format={(value) => formatNumber(value, locale)} />
        </Panel>
        <Panel title={t("overview.courses")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {d.courses.slice(0, 10).map((row) => (
              <li key={row.course} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{row.course}</span>
                <span className="text-neutral-700">{t("overview.courseLine", { enrolled: row.enrolled, completed: row.completed, failed: row.failed })}{row.completion !== null ? ` · ${row.completion}\u00a0%` : ""}</span>
              </li>
            ))}
            {d.courses.length === 0 && <li className="py-2 text-neutral-600">{t("overview.noCourses")}</li>}
          </ul>
        </Panel>
        <Panel title={t("overview.instructors")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {d.instructors.map((row) => (
              <li key={row.instructor_id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{row.name} <span className="text-caption text-neutral-600">{t(`instructorKinds.${row.kind}`)}</span></span>
                <span className="text-neutral-700">{t("overview.workload", { classes: row.classes, students: row.students, sessions: row.sessions_held, grading: row.to_grade })}</span>
              </li>
            ))}
            {d.instructors.length === 0 && <li className="py-2 text-neutral-600">{t("overview.noInstructors")}</li>}
          </ul>
        </Panel>
        <Panel title={t("overview.programmes")}>
          <HBars rows={d.programmes.map((row) => ({ label: row.programme, value: row.active + row.completed, hint: t("overview.programmeHint", { active: row.active, completed: row.completed }) }))} format={(value) => formatNumber(value, locale)} />
          {d.payments && Object.keys(d.payments).length > 0 && (
            <p className="text-body-sm text-neutral-700">
              {Object.entries(d.payments).map(([currency, value]) => t("overview.money", { validated: formatNumber(value.validated ?? 0, locale), pending: formatNumber(value.pending ?? 0, locale), currency })).join(" · ")}
            </p>
          )}
          <p className="text-caption text-neutral-600">{t("overview.revoked", { count: d.certificates_revoked })}</p>
        </Panel>
      </div>
      <Panel title={t("announce.academyWide")} description={t("announce.academyWideBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.announcements.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <span><span className="font-medium">{row.title}</span><span className="block whitespace-pre-line text-neutral-700">{row.body}</span><span className="text-caption text-neutral-600">{row.by_name} · {formatDayAndMonth(row.created_at.slice(0, 10), locale)}</span></span>
              {access.can("academy.manage") && <ActionForm action={deleteAnnouncement.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
            </li>
          ))}
        </ul>
        {access.can("academy.manage") && (
          <ActionForm action={postAnnouncement.bind(null, null)} labels={formLabels} submitLabel={t("announce.post")} variant="secondary" connected resetOnSuccess>
            <Input id="an_title" name="title" label={t("fields.title")} maxLength={160} required />
            <Textarea id="an_body" name="body" label={t("announce.body")} maxLength={4000} rows={3} required />
          </ActionForm>
        )}
      </Panel>
    </>
  );
}

export async function CatalogueView({ access, data, formLabels }: AcademyView) {
  const t = await getTranslations("academy");
  const manage = access.can("academy.manage");
  const schoolName = new Map(data.schools.map((row) => [row.id, row.name]));
  const courseLabel = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  return (
    <>
      <Panel title={t("catalogue.courses")} description={t("catalogue.coursesBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.courses.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <span>
                <Link href={`/app/academy/courses/${row.id}`} className="font-medium text-neutral-900 hover:text-link">{row.code} · {row.title}</Link>
                <span className="block text-caption text-neutral-600">
                  {[schoolName.get(row.school_id), row.duration_hours ? t("catalogue.hours", { count: Number(row.duration_hours) }) : null, row.open_to_external ? t("catalogue.external") : t("catalogue.membersOnly"),
                    data.prerequisites.filter((p) => p.course_id === row.id).map((p) => courseLabel.get(p.required_course_id)?.split(" · ")[0]).filter(Boolean).join(", ") ? t("catalogue.requires", { codes: data.prerequisites.filter((p) => p.course_id === row.id).map((p) => courseLabel.get(p.required_course_id)?.split(" · ")[0]).join(", ") }) : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              <Badge tone={TONE[row.status]}>{t(`statuses.${row.status}`)}</Badge>
            </li>
          ))}
          {data.courses.length === 0 && <li className="py-2 text-neutral-600">{t("catalogue.noCourses")}</li>}
        </ul>
        {manage && data.schools.length > 0 && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("catalogue.newCourse")}</summary>
            <ActionForm action={saveCourse.bind(null, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-3">
                <Select id="nc_school" name="school_id" label={t("fields.school")} defaultValue={data.schools[0]?.id} required>
                  {data.schools.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </Select>
                <Input id="nc_code" name="code" label={t("fields.code")} placeholder="BIB101" maxLength={20} required />
                <Input id="nc_title" name="title" label={t("fields.title")} maxLength={160} required />
                <Input id="nc_hours" name="duration_hours" type="number" step="0.5" min={0.5} label={t("fields.hours")} />
                <Input id="nc_pass" name="pass_mark" type="number" min={1} max={100} label={t("fields.passMark")} />
                <Input id="nc_lp" name="min_lesson_percent" type="number" min={0} max={100} defaultValue="0" label={t("fields.minLessons")} required />
                <Input id="nc_ap" name="min_attendance_percent" type="number" min={0} max={100} defaultValue="0" label={t("fields.minAttendance")} required />
                <Select id="nc_status" name="status" label={t("fields.status")} defaultValue="draft">
                  {CATALOGUE_STATUSES.map((value) => <option key={value} value={value}>{t(`statuses.${value}`)}</option>)}
                </Select>
              </div>
              <Textarea id="nc_desc" name="description" label={t("fields.description")} maxLength={4000} rows={2} />
              <Textarea id="nc_obj" name="objectives" label={t("fields.objectives")} maxLength={4000} rows={2} />
              <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="open_to_external" className="size-4" /> {t("fields.openExternal")}</label>
            </ActionForm>
          </details>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("catalogue.programmes")} description={t("catalogue.programmesBody")}>
          {data.programmes.map((programme) => (
            <details key={programme.id} className="rounded-md border border-neutral-200 p-3">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-body-sm">
                <span className="font-medium">{programme.code} · {programme.title}</span>
                <Badge tone={TONE[programme.status]}>{t(`statuses.${programme.status}`)}</Badge>
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-body-sm">
                {data.links.filter((link) => link.programme_id === programme.id).map((link) => (
                  <li key={link.id} className="flex items-center justify-between gap-2">
                    <span>{link.sort_order}. {courseLabel.get(link.course_id)} {link.required ? "" : `(${t("catalogue.optional")})`}</span>
                    {manage && <ActionForm action={removeProgrammeCourse.bind(null, link.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
                  </li>
                ))}
              </ul>
              <DeleteRecord kind="programme" id={programme.id} allowed={manage} />
              {manage && (
                <>
                  <ActionForm action={addProgrammeCourse.bind(null, programme.id)} labels={formLabels} submitLabel={t("catalogue.addCourse")} variant="ghost" connected resetOnSuccess>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select id={`pc_${programme.id}`} name="course_id" label={t("fields.course")} defaultValue={data.courses[0]?.id}>
                        {data.courses.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
                      </Select>
                      <Input id={`po_${programme.id}`} name="sort_order" type="number" min={1} max={999} defaultValue="10" label={t("fields.order")} required />
                      <label className="flex items-center gap-2 self-end text-body-sm"><input type="checkbox" name="required" defaultChecked className="size-4" /> {t("catalogue.required")}</label>
                    </div>
                  </ActionForm>
                  <details>
                    <summary className="cursor-pointer text-caption text-link">{t("edit")}</summary>
                    <ActionForm action={saveProgramme.bind(null, programme.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                      <ProgrammeFields t={t} data={data} programme={programme} />
                    </ActionForm>
                  </details>
                </>
              )}
            </details>
          ))}
          {manage && data.schools.length > 0 && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("catalogue.newProgramme")}</summary>
              <ActionForm action={saveProgramme.bind(null, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
                <ProgrammeFields t={t} data={data} programme={null} />
              </ActionForm>
            </details>
          )}
        </Panel>

        <Panel title={t("catalogue.schools")} description={t("catalogue.schoolsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.schools.map((row) => (
              <li key={row.id} className={`py-2 ${row.active ? "" : "opacity-60"}`}>
                <details>
                  <summary className="cursor-pointer"><span className="font-medium">{row.name}</span> <span className="text-caption text-neutral-600">{row.code}</span></summary>
                  {manage && (
                    <ActionForm action={saveSchool.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input id={`sc_c_${row.id}`} name="code" label={t("fields.code")} defaultValue={row.code} maxLength={30} required />
                        <Input id={`sc_n_${row.id}`} name="name" label={t("fields.name")} defaultValue={row.name} maxLength={120} required />
                      </div>
                      <Textarea id={`sc_d_${row.id}`} name="description" label={t("fields.description")} defaultValue={row.description ?? ""} maxLength={2000} rows={2} />
                      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="active" defaultChecked={row.active} className="size-4" /> {t("fields.active")}</label>
                    </ActionForm>
                  )}
                </details>
              </li>
            ))}
          </ul>
          {manage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("catalogue.newSchool")}</summary>
              <ActionForm action={saveSchool.bind(null, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input id="ns_code" name="code" label={t("fields.code")} placeholder="music" maxLength={30} required />
                  <Input id="ns_name" name="name" label={t("fields.name")} maxLength={120} required />
                </div>
                <Textarea id="ns_desc" name="description" label={t("fields.description")} maxLength={2000} rows={2} />
              </ActionForm>
            </details>
          )}
        </Panel>
      </div>

      {manage && data.courses.length > 1 && (
        <Panel title={t("catalogue.prerequisites")} description={t("catalogue.prerequisitesBody")}>
          <ul className="flex flex-col gap-1 text-body-sm">
            {data.prerequisites.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-2">
                <span>{courseLabel.get(row.course_id)} ← {courseLabel.get(row.required_course_id)}</span>
                <ActionForm action={removePrerequisite.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
              </li>
            ))}
          </ul>
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("catalogue.addPrerequisite")}</summary>
            <PrereqPicker t={t} data={data} formLabels={formLabels} />
          </details>
        </Panel>
      )}
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"academy">>>;
function ProgrammeFields({ t, data, programme }: { t: T; data: Data; programme: Data["programmes"][number] | null }) {
  const id = programme?.id ?? "new";
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Select id={`pr_s_${id}`} name="school_id" label={t("fields.school")} defaultValue={programme?.school_id ?? data.schools[0]?.id}>
          {data.schools.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
        <Input id={`pr_c_${id}`} name="code" label={t("fields.code")} defaultValue={programme?.code ?? ""} placeholder="DIP-BIB" maxLength={20} required />
        <Input id={`pr_t_${id}`} name="title" label={t("fields.title")} defaultValue={programme?.title ?? ""} maxLength={160} required />
        <Select id={`pr_st_${id}`} name="status" label={t("fields.status")} defaultValue={programme?.status ?? "draft"}>
          {CATALOGUE_STATUSES.map((value) => <option key={value} value={value}>{t(`statuses.${value}`)}</option>)}
        </Select>
      </div>
      <Textarea id={`pr_d_${id}`} name="description" label={t("fields.description")} defaultValue={programme?.description ?? ""} maxLength={4000} rows={2} />
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="open_to_external" defaultChecked={programme?.open_to_external ?? false} className="size-4" /> {t("fields.openExternal")}</label>
    </>
  );
}
function PrereqPicker({ t, data, formLabels }: { t: T; data: Data; formLabels: Labels }) {
  return (
    <div className="grid gap-3">
      {data.courses.map((course) => (
        <details key={course.id}>
          <summary className="cursor-pointer text-caption">{course.code} · {course.title}</summary>
          <ActionForm action={addPrerequisite.bind(null, course.id)} labels={formLabels} submitLabel={t("add")} variant="ghost" connected resetOnSuccess>
            <Select id={`pq_${course.id}`} name="required_course_id" label={t("catalogue.requiredCourse")} defaultValue="">
              <option value="" disabled>—</option>
              {data.courses.filter((row) => row.id !== course.id).map((row) => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
            </Select>
          </ActionForm>
        </details>
      ))}
    </div>
  );
}

export async function StudentsView({ access, data, formLabels, query }: AcademyView) {
  const t = await getTranslations("academy");
  const manageBranches = access.branchesFor("academy.manage");
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  return (
    <>
      <Panel title={t("students.title", { count: data.students.length })}>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="students" />
          <div className="min-w-48 flex-1"><Input id="sq" name="sq" label={t("students.search")} defaultValue={str(query.sq)} maxLength={60} /></div>
          <button type="submit" className={buttonClasses("secondary")}>{t("search")}</button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-body-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                <th className="py-2 pr-3 font-medium">{t("fields.name")}</th>
                <th className="px-3 py-2 font-medium">{t("fields.number")}</th>
                <th className="px-3 py-2 font-medium">{t("fields.branch")}</th>
                <th className="px-3 py-2 font-medium">{t("students.kind")}</th>
                <th className="py-2 pl-3 font-medium">{t("fields.status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.students.map((row) => (
                <tr key={row.id} className="border-b border-neutral-200 last:border-0">
                  <td className="py-2 pr-3"><Link href={`/app/academy/students/${row.id}`} className="font-medium text-neutral-900 hover:text-link">{row.first_name} {row.last_name}</Link></td>
                  <td className="px-3 py-2">{row.student_number}</td>
                  <td className="px-3 py-2">{branchName.get(row.branch_id) ?? "—"}</td>
                  <td className="px-3 py-2">{row.external ? t("students.external") : t("students.member")}{row.profile_id ? "" : ` · ${t("students.noLogin")}`}</td>
                  <td className="py-2 pl-3"><Badge tone={TONE[row.status]}>{t(`studentStatus.${row.status}`)}</Badge></td>
                </tr>
              ))}
              {data.students.length === 0 && <tr><td colSpan={5} className="py-3 text-neutral-600">{t("students.none")}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
      {manageBranches.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("students.registerMember")} description={t("students.registerMemberBody")}>
            <form method="get" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="tab" value="students" />
              <div className="min-w-48 flex-1"><Input id="pq" name="pq" label={t("students.findMember")} defaultValue={str(query.pq)} minLength={2} maxLength={60} /></div>
              <button type="submit" className={buttonClasses("secondary")}>{t("search")}</button>
            </form>
            {data.people.length > 0 && (
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {data.people.map((person) => {
                  const [first, ...rest] = person.name.split(" ");
                  return (
                    <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>{person.name}{person.has_login ? ` · ${t("students.hasLogin")}` : ""}</span>
                      <ActionForm action={registerStudent} labels={formLabels} submitLabel={t("students.register")} variant="ghost" connected quiet>
                        <input type="hidden" name="person_id" value={person.id} />
                        <input type="hidden" name="first_name" value={first} />
                        <input type="hidden" name="last_name" value={rest.join(" ") || first} />
                        <input type="hidden" name="phone" value={person.phone ?? ""} />
                        <input type="hidden" name="email" value={person.email ?? ""} />
                        <input type="hidden" name="branch_id" value={manageBranches.some((branch) => branch.id === person.branch_id) ? person.branch_id : manageBranches[0].id} />
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title={t("students.registerExternal")} description={t("students.registerExternalBody")}>
            <ActionForm action={registerStudent} labels={formLabels} submitLabel={t("students.register")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-2">
                <Input id="ex_first" name="first_name" label={t("fields.firstName")} maxLength={80} required />
                <Input id="ex_last" name="last_name" label={t("fields.lastName")} maxLength={80} required />
                <Input id="ex_phone" name="phone" type="tel" label={t("fields.phone")} maxLength={40} />
                <Input id="ex_email" name="email" type="email" label={t("fields.email")} maxLength={200} />
                <Input id="ex_city" name="city" label={t("fields.city")} maxLength={120} />
                <Select id="ex_branch" name="branch_id" label={t("fields.branch")} defaultValue={manageBranches[0]?.id}>
                  {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </Select>
              </div>
            </ActionForm>
          </Panel>
        </div>
      )}
    </>
  );
}

export async function ApplicationsView({ access, data, locale, formLabels }: AcademyView) {
  const t = await getTranslations("academy");
  const manageBranches = access.branchesFor("academy.manage");
  const courseLabel = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const programmeLabel = new Map(data.programmes.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const waiting = data.applications.filter((row) => row.status === "submitted");
  const matchesOf = (id: string) => data.matches.filter((row) => row.application_id === id);
  const studentOf = new Map(data.acceptedStudents.map((row) => [row.id, row]));
  const link = await accessLabels();
  return (
    <>
      {!data.settings?.applications_open && <Notice tone="info">{t("applications.closed")}</Notice>}
      <Panel title={t("applications.waiting", { count: waiting.length })} description={t("applications.body")}>
        {waiting.length === 0 ? <p className="text-body-sm text-neutral-600">{t("applications.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {waiting.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <span>
                  <span className="font-medium text-neutral-900">{row.first_name} {row.last_name}</span>
                  <span className="block text-caption text-neutral-600">{[row.email, row.phone, row.city, formatDayAndMonth(row.created_at.slice(0, 10), locale)].filter(Boolean).join(" · ")}</span>
                  <span className="block">{row.programme_id ? programmeLabel.get(row.programme_id) : row.course_id ? courseLabel.get(row.course_id) : ""}</span>
                </span>
                {row.motivation && <p className="whitespace-pre-line text-neutral-700">{row.motivation}</p>}
                {row.church_background && <p className="text-caption text-neutral-600">{t("applications.background")} {row.church_background}</p>}
                {manageBranches.length > 0 && (
                  <ActionForm action={decideApplication.bind(null, row.id)} labels={formLabels} submitLabel={t("applications.record")} variant="secondary" connected>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Select id={`ad_${row.id}`} name="decision" label={t("applications.decision")} defaultValue="accepted">
                        <option value="accepted">{t("applications.accept")}</option>
                        <option value="declined">{t("applications.decline")}</option>
                      </Select>
                      <Select id={`ab_${row.id}`} name="branch_id" label={t("fields.branch")} defaultValue={manageBranches[0]?.id}>
                        {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                      </Select>
                      {matchesOf(row.id).length > 0 && (
                        <Select id={`ap_${row.id}`} name="person_id" label={t("applications.who")} defaultValue={matchesOf(row.id).find((match) => match.sure)?.person_id ?? ""}>
                          <option value="">{t("applications.notMember")}</option>
                          {matchesOf(row.id).map((match) => <option key={match.person_id} value={match.person_id}>{match.same_phone ? t("applications.memberSamePhone", { name: match.name }) : t("applications.member", { name: match.name })}</option>)}
                        </Select>
                      )}
                      <Input id={`an_${row.id}`} name="note" label={t("fields.note")} maxLength={1000} />
                    </div>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-caption text-neutral-600">{t("applications.after")}</p>
      </Panel>
      <Panel title={t("applications.decided")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.applications.filter((row) => row.status !== "submitted").slice(0, 50).map((row) => (
            <li key={row.id} className="flex flex-col gap-2 py-3">
             <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {row.student_id ? <Link href={`/app/academy/students/${row.student_id}`} className="font-medium text-link">{row.first_name} {row.last_name}</Link> : <span className="font-medium">{row.first_name} {row.last_name}</span>}
                <span className="block text-caption text-neutral-600">{[row.decided_by_name, row.decision_note].filter(Boolean).join(" · ")}</span>
              </span>
              <Badge tone={TONE[row.status]}>{t(`applicationStatus.${row.status}`)}</Badge>
             </div>
             {(() => {
               const student = row.student_id ? studentOf.get(row.student_id) : undefined;
               if (!student || row.status !== "accepted" || !manageBranches.some((branch) => branch.id === student.branch_id)) return null;
               return student.profile_id ? <p className="text-caption text-success-ink">{t("applications.hasAccess")}</p> : <StudentAccess studentId={student.id} uid={row.id} phone={student.phone ?? row.phone} hasLogin={false} labels={link} />;
             })()}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

export async function InstructorsView({ access, data, formLabels, query }: AcademyView) {
  const t = await getTranslations("academy");
  const catalogue = access.can("academy.manage") && access.branchesFor("academy.manage").length === access.branches.length;
  const manageBranches = access.branchesFor("academy.manage");
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const invite = await inviteLabels();
  return (
    <>
      <Panel title={t("instructors.title", { count: data.instructors.length })} description={t("instructors.body")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.instructors.map((row) => {
            const canManage = catalogue || (row.kind === "branch" && manageBranches.some((branch) => branch.id === row.branch_id));
            return (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span>
                    <span className="font-medium text-neutral-900">{row.first_name} {row.last_name}</span>
                    <span className="block text-caption text-neutral-600">{[t(`instructorKinds.${row.kind}`), row.branch_id ? branchName.get(row.branch_id) : null, row.approved_by_name ? t("instructors.approvedBy", { name: row.approved_by_name }) : null, row.profile_id ? t("instructors.hasLogin") : t("instructors.noLogin")].filter(Boolean).join(" · ")}</span>
                    {row.qualifications && <span className="block text-neutral-700">{row.qualifications}</span>}
                  </span>
                  <Badge tone={TONE[row.status]}>{t(`instructorStatus.${row.status}`)}</Badge>
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    {row.status !== "approved" && <ActionForm action={setInstructorStatus.bind(null, row.id, "approved")} labels={formLabels} submitLabel={t("instructors.approve")} variant="secondary" connected quiet />}
                    {row.status === "approved" && <ActionForm action={setInstructorStatus.bind(null, row.id, "suspended")} labels={formLabels} submitLabel={t("instructors.suspend")} variant="ghost" connected quiet confirm={t("instructors.suspendConfirm")} />}
                    {row.status !== "retired" && <ActionForm action={setInstructorStatus.bind(null, row.id, "retired")} labels={formLabels} submitLabel={t("instructors.retire")} variant="ghost" connected quiet />}
                  </div>
                )}
                {canManage && (
                  <details>
                    <summary className="cursor-pointer text-caption text-link">{t("instructors.edit")}</summary>
                    <ActionForm action={saveInstructor.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} connected>
                      <div className="grid gap-4 md:grid-cols-2">
                        <Input id={`if_${row.id}`} name="first_name" label={t("fields.firstName")} defaultValue={row.first_name} maxLength={80} required />
                        <Input id={`il_${row.id}`} name="last_name" label={t("fields.lastName")} defaultValue={row.last_name} maxLength={80} required />
                        <Input id={`ip_${row.id}`} name="phone" type="tel" label={t("fields.phone")} defaultValue={row.phone ?? ""} />
                        <Input id={`ie_${row.id}`} name="email" type="email" label={t("fields.email")} defaultValue={row.email ?? ""} />
                      </div>
                      <Textarea id={`iq_${row.id}`} name="qualifications" label={t("instructors.qualifications")} defaultValue={row.qualifications ?? ""} maxLength={3000} rows={2} />
                      <Textarea id={`ib_${row.id}`} name="bio" label={t("instructors.bio")} defaultValue={row.bio ?? ""} maxLength={3000} rows={3} />
                    </ActionForm>
                  </details>
                )}
                {canManage && !row.profile_id && !row.person_id && (
                  <details>
                    <summary className="cursor-pointer text-caption text-link">{t("instructors.invite")}</summary>
                    <AcademyInvite kind="instructor" id={row.id} defaultEmail={row.email ?? ""} pendingEmail={row.invite_email} labels={invite} />
                  </details>
                )}
              </li>
            );
          })}
          {data.instructors.length === 0 && <li className="py-2 text-neutral-600">{t("instructors.none")}</li>}
        </ul>
      </Panel>
      {manageBranches.length > 0 && (
        <Panel title={t("instructors.add")} description={t("instructors.addBody")}>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value="instructors" />
            <div className="min-w-48 flex-1"><Input id="ipq" name="pq" label={t("students.findMember")} defaultValue={str(query.pq)} minLength={2} maxLength={60} /></div>
            <button type="submit" className={buttonClasses("secondary")}>{t("search")}</button>
          </form>
          <ActionForm action={addInstructor} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
            {data.people.length > 0 && (
              <Select id="in_person" name="person_id" label={t("instructors.member")} defaultValue="">
                <option value="">{t("instructors.notMember")}</option>
                {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
              </Select>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              <Input id="in_first" name="first_name" label={t("fields.firstName")} maxLength={80} required />
              <Input id="in_last" name="last_name" label={t("fields.lastName")} maxLength={80} required />
              <Select id="in_kind" name="kind" label={t("instructors.kind")} defaultValue={catalogue ? "central" : "branch"}>
                {catalogue && <option value="central">{t("instructorKinds.central")}</option>}
                <option value="branch">{t("instructorKinds.branch")}</option>
              </Select>
              <Select id="in_branch" name="branch_id" label={t("instructors.branchIf")} defaultValue="">
                <option value="">—</option>
                {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
              <Input id="in_phone" name="phone" type="tel" label={t("fields.phone")} maxLength={40} />
              <Input id="in_email" name="email" type="email" label={t("fields.email")} maxLength={200} />
            </div>
            <Textarea id="in_qual" name="qualifications" label={t("instructors.qualifications")} maxLength={3000} rows={2} />
            <Textarea id="in_bio" name="bio" label={t("instructors.bio")} maxLength={3000} rows={2} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

export async function ClassesView({ access, data, locale, formLabels }: AcademyView) {
  const t = await getTranslations("academy");
  const manageBranches = access.branchesFor("academy.manage");
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const courseLabel = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const instructorName = new Map(data.instructors.map((row) => [row.id, `${row.first_name} ${row.last_name}`]));
  return (
    <>
      <Panel title={t("classes.title", { count: data.classes.length })}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.classes.map((row) => {
            const counts = data.enrolments.filter((e) => e.class_id === row.id);
            return (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span>
                  <Link href={`/app/academy/classes/${row.id}`} className="font-medium text-neutral-900 hover:text-link">{row.title}</Link>
                  <span className="block text-caption text-neutral-600">
                    {[courseLabel.get(row.course_id), branchName.get(row.branch_id), t(`paces.${row.pace}`), t(`deliveries.${row.delivery}`), row.starts_on ? formatDayAndMonth(row.starts_on, locale) : null,
                      data.classInstructors.filter((ci) => ci.class_id === row.id).map((ci) => instructorName.get(ci.instructor_id)).join(", ") || t("classes.noInstructor")].filter(Boolean).join(" · ")}
                  </span>
                  <span className="block text-caption text-neutral-700">{t("classes.counts", { enrolled: counts.filter((e) => e.status === "enrolled").length, requested: counts.filter((e) => e.status === "requested").length, completed: counts.filter((e) => e.status === "completed").length })}{row.capacity ? ` · ${t("classes.capacity", { count: row.capacity })}` : ""}</span>
                </span>
                <Badge tone={TONE[row.status]}>{t(`classStatus.${row.status}`)}</Badge>
              </li>
            );
          })}
          {data.classes.length === 0 && <li className="py-2 text-neutral-600">{t("classes.none")}</li>}
        </ul>
      </Panel>
      {manageBranches.length > 0 && data.courses.length > 0 && (
        <Panel title={t("classes.new")} description={t("classes.newBody")}>
          <ActionForm action={saveClass.bind(null, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
            <ClassFields t={t} courses={data.courses} branches={manageBranches} klass={null} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

export function ClassFields({ t, courses, branches, klass }: { t: T; courses: { id: string; code: string; title: string }[]; branches: { id: string; name: string }[]; klass: { course_id: string; branch_id: string; title: string; pace: string; delivery: string; starts_on: string | null; ends_on: string | null; place: string | null; meeting_url: string | null; capacity: number | null; self_enrol: boolean; status: string } | null }) {
  const id = klass ? "edit" : "new";
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Select id={`cl_course_${id}`} name="course_id" label={t("fields.course")} defaultValue={klass?.course_id ?? courses[0]?.id}>
          {courses.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
        </Select>
        <Input id={`cl_title_${id}`} name="title" label={t("fields.title")} defaultValue={klass?.title ?? ""} placeholder="BIB101 — Kolwezi 2027" maxLength={160} required />
        <Select id={`cl_branch_${id}`} name="branch_id" label={t("fields.branch")} defaultValue={klass?.branch_id ?? branches[0]?.id}>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </Select>
        <Select id={`cl_pace_${id}`} name="pace" label={t("classes.pace")} defaultValue={klass?.pace ?? "instructor_led"}>
          {PACES.map((value) => <option key={value} value={value}>{t(`paces.${value}`)}</option>)}
        </Select>
        <Select id={`cl_del_${id}`} name="delivery" label={t("classes.delivery")} defaultValue={klass?.delivery ?? "physical"}>
          {DELIVERIES.map((value) => <option key={value} value={value}>{t(`deliveries.${value}`)}</option>)}
        </Select>
        <Select id={`cl_status_${id}`} name="status" label={t("fields.status")} defaultValue={klass?.status ?? "planned"}>
          {CLASS_STATUSES.map((value) => <option key={value} value={value}>{t(`classStatus.${value}`)}</option>)}
        </Select>
        <Input id={`cl_start_${id}`} name="starts_on" type="date" label={t("fields.start")} defaultValue={klass?.starts_on ?? ""} />
        <Input id={`cl_end_${id}`} name="ends_on" type="date" label={t("fields.end")} defaultValue={klass?.ends_on ?? ""} />
        <Input id={`cl_cap_${id}`} name="capacity" type="number" min={1} max={5000} label={t("classes.capacityLabel")} defaultValue={klass?.capacity ? String(klass.capacity) : ""} />
        <Input id={`cl_place_${id}`} name="place" label={t("classes.place")} defaultValue={klass?.place ?? ""} maxLength={200} />
        <Input id={`cl_url_${id}`} name="meeting_url" type="url" label={t("classes.meetingUrl")} defaultValue={klass?.meeting_url ?? ""} placeholder="https://" maxLength={500} />
      </div>
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="self_enrol" defaultChecked={klass?.self_enrol ?? false} className="size-4" /> {t("classes.selfEnrol")}</label>
    </>
  );
}

export async function FinanceView({ access, data, locale, formLabels }: AcademyView) {
  const t = await getTranslations("academy");
  const finance = access.can("academy.finance");
  const courseLabel = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const programmeLabel = new Map(data.programmes.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const money = (value: number | string, currency: string) => `${formatNumber(Number(value), locale)}\u00a0${currency}`;
  return (
    <>
      {!data.settings?.finance_account_id && <Notice tone="pending">{t("finance.noAccount")}</Notice>}
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("finance.fees")} description={t("finance.feesBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.fees.map((row) => (
              <li key={row.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${row.active ? "" : "opacity-60"}`}>
                <span>
                  <span className="font-medium">{row.label}</span> · {money(row.amount, row.currency)}
                  <span className="block text-caption text-neutral-600">{[t(`feeKinds.${row.kind}`), row.course_id ? courseLabel.get(row.course_id) : null, row.programme_id ? programmeLabel.get(row.programme_id) : null, row.external_only ? t("finance.externalOnly") : null].filter(Boolean).join(" · ")}</span>
                </span>
                {finance && <ActionForm action={setFeeActive.bind(null, row.id, !row.active)} labels={formLabels} submitLabel={row.active ? t("finance.stop") : t("finance.restore")} variant="ghost" connected quiet />}
              </li>
            ))}
            {data.fees.length === 0 && <li className="py-2 text-neutral-600">{t("finance.noFees")}</li>}
          </ul>
          {finance && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("finance.addFee")}</summary>
              <ActionForm action={addFee} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-3">
                  <Select id="fe_kind" name="kind" label={t("finance.kind")} defaultValue="course">
                    {FEE_KINDS.map((value) => <option key={value} value={value}>{t(`feeKinds.${value}`)}</option>)}
                  </Select>
                  <Select id="fe_course" name="course_id" label={t("finance.courseIf")} defaultValue="">
                    <option value="">—</option>
                    {data.courses.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
                  </Select>
                  <Select id="fe_prog" name="programme_id" label={t("finance.programmeIf")} defaultValue="">
                    <option value="">—</option>
                    {data.programmes.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
                  </Select>
                  <Input id="fe_label" name="label" label={t("fields.label")} maxLength={120} required />
                  <Input id="fe_amount" name="amount" inputMode="decimal" label={t("fields.amount")} required />
                  <Select id="fe_cur" name="currency" label={t("fields.currency")} defaultValue="USD">
                    {CURRENCIES.map((value) => <option key={value} value={value}>{value}</option>)}
                  </Select>
                </div>
                <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="external_only" className="size-4" /> {t("finance.externalOnlyLabel")}</label>
              </ActionForm>
            </details>
          )}
        </Panel>
        <Panel title={t("finance.payments")} description={t("finance.paymentsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.payments.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <Link href={`/me/academy/receipt/${row.id}`} className="font-medium text-link">{row.receipt_number}</Link> · {money(row.amount, row.currency)}
                  <span className="block text-caption text-neutral-600">{[data.studentName.get(row.student_id), formatDayAndMonth(row.received_on, locale), t(`methods.${row.method}`), row.reference, row.received_by_name].filter(Boolean).join(" · ")}</span>
                </span>
                <Badge tone={TONE[row.fin_status]}>{t(`finStatus.${row.fin_status}`)}</Badge>
              </li>
            ))}
            {data.payments.length === 0 && <li className="py-2 text-neutral-600">{t("finance.noPayments")}</li>}
          </ul>
          <p className="text-caption text-neutral-600">{t("finance.howToPay")}</p>
        </Panel>
      </div>
    </>
  );
}

export async function CertificatesView({ access, data, locale, formLabels }: AcademyView) {
  const t = await getTranslations("academy");
  const certify = access.can("academy.certify");
  const courseLabel = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const programmeLabel = new Map(data.programmes.map((row) => [row.id, row.title]));
  const certified = new Set(data.certificates.filter((row) => row.status === "valid").flatMap((row) => [row.enrolment_id, row.programme_enrolment_id]).filter(Boolean));
  const toIssue = data.completed.filter((row) => !certified.has(row.id));
  const programmesToIssue = data.programmeDone.filter((row) => !certified.has(row.id));
  const upload = await uploadLabels();
  return (
    <>
      {certify && data.signatories.filter((row) => row.active).length === 0 && <Notice tone="pending">{t("certificates.noSignatory")}</Notice>}
      <Panel title={t("certificates.toIssue", { count: toIssue.length + programmesToIssue.length })} description={t("certificates.toIssueBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {toIssue.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className="font-medium">{data.studentName.get(row.student_id) ?? "—"}</span><span className="block text-caption text-neutral-600">{courseLabel.get(row.course_id)} · {row.final_grade ?? "—"}{row.completed_on ? ` · ${formatDayAndMonth(row.completed_on, locale)}` : ""}</span></span>
              {certify && <ActionForm action={issueCertificate.bind(null, row.id, null)} labels={formLabels} submitLabel={t("certificates.issue")} variant="secondary" connected quiet confirm={t("certificates.issueConfirm")} />}
            </li>
          ))}
          {programmesToIssue.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className="font-medium">{data.studentName.get(row.student_id) ?? "—"}</span><span className="block text-caption text-neutral-600">{t("certificates.programme")} · {programmeLabel.get(row.programme_id)}</span></span>
              {certify && <ActionForm action={issueCertificate.bind(null, null, row.id)} labels={formLabels} submitLabel={t("certificates.issue")} variant="secondary" connected quiet confirm={t("certificates.issueConfirm")} />}
            </li>
          ))}
          {toIssue.length + programmesToIssue.length === 0 && <li className="py-2 text-neutral-600">{t("certificates.nothingToIssue")}</li>}
        </ul>
      </Panel>
      <Panel title={t("certificates.issued")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.certificates.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <Link href={`/me/academy/certificate/${row.id}`} className="font-medium text-link">{row.number}</Link> · {row.student_name}
                <span className="block text-caption text-neutral-600">{[row.title, row.final_grade, formatDayAndMonth(row.issued_on, locale), row.status_reason].filter(Boolean).join(" · ")}</span>
              </span>
              <Badge tone={TONE[row.status]}>{t(`certificateStatus.${row.status}`)}</Badge>
            </li>
          ))}
          {data.certificates.length === 0 && <li className="py-2 text-neutral-600">{t("certificates.none")}</li>}
        </ul>
        <p className="text-caption text-neutral-600">{t("certificates.revokeHow")}</p>
      </Panel>
      {certify && (
        <Panel title={t("certificates.signatories")} description={t("certificates.signatoriesBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.signatories.map((row) => (
              <li key={row.id} className={`flex flex-col gap-2 py-2 ${row.active ? "" : "opacity-60"}`}>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span><span className="font-medium">{row.name}</span> · {row.title}</span>
                  {row.signature_path ? <OpenAcademyFile kind="signature" id={row.id} label={t("certificates.seeSignature")} failedLabel={t("openFailed")} /> : <Badge tone="warning">{t("certificates.noSignature")}</Badge>}
                </span>
                <details>
                  <summary className="cursor-pointer text-caption text-link">{t("edit")}</summary>
                  <ActionForm action={saveSignatory.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Input id={`sg_n_${row.id}`} name="name" label={t("fields.name")} defaultValue={row.name} maxLength={120} required />
                      <Input id={`sg_t_${row.id}`} name="title" label={t("certificates.signatoryTitle")} defaultValue={row.title} maxLength={120} required />
                      <Input id={`sg_o_${row.id}`} name="sort_order" type="number" min={1} max={9} label={t("fields.order")} defaultValue={String(row.sort_order)} required />
                    </div>
                    <FileUpload target={{ signature: true }} accept="image/png,image/jpeg,image/webp" label={t("certificates.signatureImage")} labels={upload} />
                    <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="active" defaultChecked={row.active} className="size-4" /> {t("fields.active")}</label>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("certificates.addSignatory")}</summary>
            <ActionForm action={saveSignatory.bind(null, null)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input id="sg_name" name="name" label={t("fields.name")} maxLength={120} required />
                <Input id="sg_title" name="title" label={t("certificates.signatoryTitle")} placeholder={t("certificates.signatoryPlaceholder")} maxLength={120} required />
                <Input id="sg_order" name="sort_order" type="number" min={1} max={9} defaultValue="1" label={t("fields.order")} required />
              </div>
              <FileUpload target={{ signature: true }} accept="image/png,image/jpeg,image/webp" label={t("certificates.signatureImage")} labels={upload} />
              <input type="hidden" name="active" value="on" />
            </ActionForm>
          </details>
        </Panel>
      )}
    </>
  );
}

export async function SettingsView({ access, data, formLabels }: AcademyView) {
  const t = await getTranslations("academy");
  const s = data.settings;
  if (!s) return <Notice tone="info">{t("setup.body")}</Notice>;
  const bands = Array.isArray(s.grade_bands) ? (s.grade_bands as { label: string; min: number }[]).map((band) => `${band.label} ${band.min}`).join("\n") : "";
  if (!access.can("academy.manage")) return <Notice tone="info">{t("settings.readOnly")}</Notice>;
  return (
    <Panel title={t("settings.title")} description={t("settings.body")}>
      <ActionForm action={saveAcademySettings} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
        <div className="grid gap-3 md:grid-cols-3">
          <Input id="st_sp" name="student_prefix" label={t("settings.studentPrefix")} defaultValue={s.student_prefix} maxLength={6} required />
          <Input id="st_cp" name="certificate_prefix" label={t("settings.certificatePrefix")} defaultValue={s.certificate_prefix} maxLength={6} required />
          <Input id="st_pm" name="pass_mark" type="number" min={1} max={100} label={t("settings.passMark")} defaultValue={String(s.default_pass_mark)} required />
          <Select id="st_acc" name="finance_account" label={t("settings.account")} defaultValue={s.finance_account_id ?? ""}>
            <option value="">—</option>
            {data.accounts.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select>
        </div>
        <Textarea id="st_bands" name="grade_bands" label={t("settings.bands")} helper={t("settings.bandsHelp")} defaultValue={bands} rows={5} maxLength={400} />
        <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="applications_open" defaultChecked={s.applications_open} className="size-4" /> {t("settings.applicationsOpen")}</label>
        <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="requires_payment" defaultChecked={s.certificate_requires_payment} className="size-4" /> {t("settings.requiresPayment")}</label>
        {data.accounts.length === 0 && <p className="text-caption text-neutral-600">{t("settings.noAccounts")}</p>}
      </ActionForm>
    </Panel>
  );
}

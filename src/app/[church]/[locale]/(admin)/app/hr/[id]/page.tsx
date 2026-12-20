import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import {
  activateContract,
  addContract,
  addEmergencyContact,
  addEmployeeComponent,
  addObjective,
  addSalary,
  addTraining,
  changePost,
  completeTraining,
  endContract,
  proposeAppointment,
  recordDeparture,
  removeDocument,
  removeEmergencyContact,
  renewContract,
  requestLeave,
  saveEmployeeDetails,
  setObjectiveStatus,
  uploadDocument,
  writeManagerReview,
} from "@/modules/hr/actions";
import { CATEGORIES, CONTRACT_KINDS, CURRENCIES, daysUntil, DOCUMENT_CATEGORIES, END_REASONS, OBJECTIVE_STATUSES, POST_REASONS, TRAINING_KINDS, TRAINING_STATUSES } from "@/modules/hr/model";
import { OpenFile } from "@/modules/hr/open-file";
import { loadEmployee } from "@/modules/hr/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("hr");
  return { title: t("file.title"), robots: { index: false } };
}

const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  active: "success", probation: "info", suspended: "warning", left: "neutral", draft: "neutral", renewed: "info", ended: "neutral", terminated: "danger",
  requested: "warning", supervisor_approved: "info", approved: "success", rejected: "danger", cancelled: "neutral",
};

/** One staff file. Every section shows only what the database lets the reader see. */
export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("hr"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success || !access.can("hr.view")) return <NoAccess />;
  const personQuery = typeof query.q === "string" ? query.q : "";
  const data = await loadEmployee(access, id, personQuery);
  if (!data?.employee) return <NoAccess />;
  const e = data.employee;
  const today = todayIn(church.timeZone);
  const manage = access.branchesFor("hr.manage").some((branch) => branch.id === e.branch_id);
  const payroll = access.can("hr.payroll");
  const current = e.status !== "left";
  const day = (value: string) => formatDayAndMonth(value, locale);
  const long = (value: string) => formatLongDate(value, locale, "UTC");
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const positionTitle = new Map(data.positions.map((row) => [row.id, row.title]));
  const departmentName = new Map(data.departments.map((row) => [row.id, row.name]));
  const typeName = new Map(data.leaveTypes.map((row) => [row.id, row.name]));
  const cycleName = new Map(data.cycles.map((row) => [row.id, row.name]));
  const componentName = new Map(data.components.map((row) => [row.id, row.name]));
  const colleagues = data.staff.filter((row) => row.status !== "left" && row.id !== e.id);
  const money = (value: number | string, currency: string) => `${formatNumber(Number(value), locale)}\u00a0${currency}`;
  const activeContract = data.contracts.find((row) => row.status === "active");
  const openReviews = data.reviews.filter((row) => row.status === "open" || row.status === "self_done");

  return (
    <>
      <PageHeader title={`${e.first_name} ${e.last_name}`} description={[e.employee_number, e.position_id ? positionTitle.get(e.position_id) : null, branchName.get(e.branch_id)].filter(Boolean).join(" · ")} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/app/hr?tab=staff" className={buttonClasses("ghost", "min-h-9 px-3 py-1 text-body-sm")}>← {t("file.back")}</Link>
        <Badge tone={TONE[e.status]}>{t(`statuses.${e.status}`)}</Badge>
        <span className="text-body-sm text-neutral-700">{t(`categories.${e.category}`)} · {t("file.since", { date: long(e.start_date) })}</span>
        {e.supervisor_employee_id && <span className="text-body-sm text-neutral-700">· {t("file.reportsTo", { name: data.staffName.get(e.supervisor_employee_id) ?? "—" })}</span>}
      </div>
      {e.status === "left" && <Notice tone="info">{t("file.left", { date: e.end_date ? long(e.end_date) : "—", reason: e.end_reason ? t(`endReasons.${e.end_reason}`) : "—" })}</Notice>}
      {activeContract?.ends_on && daysUntil(activeContract.ends_on, today) <= 60 && <Notice tone="pending">{t("file.contractEnds", { date: long(activeContract.ends_on) })}</Notice>}
      {current && !activeContract && <Notice tone="pending">{t("file.noContract")}</Notice>}

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("file.details")}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-sm">
            <dt className="text-neutral-600">{t("fields.phone")}</dt><dd>{e.phone ?? "—"}</dd>
            <dt className="text-neutral-600">{t("fields.email")}</dt><dd className="break-all">{e.email ?? "—"}</dd>
            <dt className="text-neutral-600">{t("fields.address")}</dt><dd>{e.address ?? "—"}</dd>
            <dt className="text-neutral-600">{t("fields.department")}</dt><dd>{e.department_id ? departmentName.get(e.department_id) : "—"}</dd>
            <dt className="text-neutral-600">{t("file.memberLink")}</dt><dd>{e.person_id ? (e.profile_id ? t("file.linkedLogin") : t("file.linkedMember")) : t("file.notLinked")}</dd>
          </dl>
          {manage && current && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.edit")}</summary>
              <form method="get" className="mt-2 flex flex-wrap items-end gap-2">
                <div className="min-w-48 flex-1"><Input id="fq" name="q" label={t("staff.findMember")} defaultValue={personQuery} minLength={2} maxLength={60} /></div>
                <button type="submit" className={buttonClasses("secondary")}>{t("staff.find")}</button>
              </form>
              <ActionForm action={saveEmployeeDetails.bind(null, e.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                <Select id="fd_link" name="link" label={t("staff.link")} defaultValue="">
                  <option value="">{t("file.keepLink")}</option>
                  {e.person_id && <option value="none">{t("file.removeLink")}</option>}
                  {data.people.map((person) => <option key={person.id} value={`${person.id}:${person.profile_id ?? ""}`}>{person.name}{person.has_login ? ` · ${t("staff.hasLogin")}` : ""}</option>)}
                </Select>
                <div className="grid gap-3 md:grid-cols-2">
                  <Input id="fd_first" name="first_name" label={t("fields.firstName")} defaultValue={e.first_name} maxLength={80} required />
                  <Input id="fd_last" name="last_name" label={t("fields.lastName")} defaultValue={e.last_name} maxLength={80} required />
                  <Input id="fd_other" name="other_names" label={t("fields.otherNames")} defaultValue={e.other_names ?? ""} maxLength={120} />
                  <Input id="fd_phone" name="phone" type="tel" label={t("fields.phone")} defaultValue={e.phone ?? ""} maxLength={40} />
                  <Input id="fd_email" name="email" type="email" label={t("fields.email")} defaultValue={e.email ?? ""} maxLength={200} />
                  <Input id="fd_addr" name="address" label={t("fields.address")} defaultValue={e.address ?? ""} maxLength={300} />
                  <Select id="fd_cat" name="category" label={t("fields.category")} defaultValue={e.category}>
                    {CATEGORIES.map((value) => <option key={value} value={value}>{t(`categories.${value}`)}</option>)}
                  </Select>
                  <Select id="fd_status" name="status" label={t("staff.status")} defaultValue={e.status}>
                    {(["active", "probation", "suspended"] as const).map((value) => <option key={value} value={value}>{t(`statuses.${value}`)}</option>)}
                  </Select>
                </div>
              </ActionForm>
            </details>
          )}
        </Panel>

        <Panel title={t("file.contacts")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.contacts.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-2 py-2">
                <span>{row.priority}. <span className="font-medium">{row.name}</span>{row.relationship ? ` (${row.relationship})` : ""} · <a href={`tel:${row.phone}`} className="text-primary-700">{row.phone}</a></span>
                {manage && <ActionForm action={removeEmergencyContact.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />}
              </li>
            ))}
            {data.contacts.length === 0 && <li className="py-2 text-neutral-600">{t("file.noContacts")}</li>}
          </ul>
          {manage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.addContact")}</summary>
              <ActionForm action={addEmergencyContact.bind(null, e.id)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-2">
                  <Input id="ec_name" name="name" label={t("fields.fullName")} maxLength={160} required />
                  <Input id="ec_rel" name="relationship" label={t("file.relationship")} maxLength={60} />
                  <Input id="ec_phone" name="phone" type="tel" label={t("fields.phone")} minLength={5} maxLength={40} required />
                  <Input id="ec_prio" name="priority" type="number" min={1} max={5} label={t("file.priority")} defaultValue="1" required />
                </div>
              </ActionForm>
            </details>
          )}
        </Panel>
      </div>

      <Panel title={t("file.post")} description={t("file.postBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.history.map((row) => (
            <li key={row.id} className="py-2">
              <span className="font-medium text-neutral-900">{row.position_id ? positionTitle.get(row.position_id) : t("file.noPost")}</span>
              <span className="text-neutral-700"> · {branchName.get(row.branch_id) ?? "—"}</span>
              <span className="block text-caption text-neutral-600">{[t("file.from", { date: day(row.from_date) }), t(`historyReasons.${row.reason}`), row.supervisor_employee_id ? t("file.reportsTo", { name: data.staffName.get(row.supervisor_employee_id) ?? "—" }) : null, row.by_name, row.note].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
        {manage && current && (
          <div className="grid gap-4 xl:grid-cols-2">
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.changePost")}</summary>
              <ActionForm action={changePost.bind(null, e.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                <div className="grid gap-3 md:grid-cols-2">
                  <Select id="cp_pos" name="position_id" label={t("fields.position")} defaultValue={e.position_id ?? ""}>
                    <option value="">—</option>
                    {data.positions.filter((row) => row.active && !row.is_leadership).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
                  </Select>
                  <Select id="cp_branch" name="branch_id" label={t("fields.branch")} defaultValue={e.branch_id}>
                    {access.branchesFor("hr.manage").map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </Select>
                  <Select id="cp_sup" name="supervisor_employee_id" label={t("fields.supervisor")} defaultValue={e.supervisor_employee_id ?? ""}>
                    <option value="">—</option>
                    {colleagues.map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name}</option>)}
                  </Select>
                  <Input id="cp_from" name="from_date" type="date" label={t("file.fromDate")} defaultValue={today} required />
                  <Select id="cp_reason" name="reason" label={t("file.reason")} defaultValue="transfer">
                    {POST_REASONS.map((value) => <option key={value} value={value}>{t(`historyReasons.${value}`)}</option>)}
                  </Select>
                  <Input id="cp_note" name="note" label={t("leave.note")} maxLength={500} />
                </div>
                <p className="text-caption text-neutral-600">{t("file.changePostNote")}</p>
              </ActionForm>
            </details>
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.propose")}</summary>
              <ActionForm action={proposeAppointment} labels={formLabels} submitLabel={t("recruitment.proposeSubmit")} variant="secondary" connected resetOnSuccess>
                <input type="hidden" name="employee_id" value={e.id} />
                <div className="grid gap-3 md:grid-cols-2">
                  <Select id="pa_kind" name="kind" label={t("file.kind")} defaultValue="promotion">
                    {(["promotion", "transfer", "leadership"] as const).map((value) => <option key={value} value={value}>{t(`appointmentKinds.${value}`)}</option>)}
                  </Select>
                  <Select id="pa_pos" name="position_id" label={t("fields.position")} defaultValue={data.positions.find((row) => row.active)?.id} required>
                    {data.positions.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.title}{row.is_leadership ? ` · ${t("structure.leadership")}` : ""}</option>)}
                  </Select>
                  <Select id="pa_branch" name="branch_id" label={t("fields.branch")} defaultValue={e.branch_id}>
                    {access.branchesFor("hr.manage").map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </Select>
                  <Select id="pa_sup" name="supervisor_employee_id" label={t("fields.supervisor")} defaultValue={e.supervisor_employee_id ?? ""}>
                    <option value="">—</option>
                    {colleagues.map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name}</option>)}
                  </Select>
                  <Input id="pa_from" name="starts_on" type="date" label={t("fields.startDate")} required />
                </div>
                <Textarea id="pa_just" name="justification" label={t("recruitment.justification")} minLength={10} maxLength={2000} rows={2} required />
                <p className="text-caption text-neutral-600">{t("file.proposeNote")}</p>
              </ActionForm>
            </details>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("file.contracts")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.contracts.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-neutral-900">{row.reference}</span> · {t(`contractKinds.${row.kind}`)}
                    <span className="block text-caption text-neutral-600">{[`${day(row.starts_on)} → ${row.ends_on ? day(row.ends_on) : t("file.openEnded")}`, row.probation_ends_on ? t("file.probationTo", { date: day(row.probation_ends_on) }) : null, row.signed_on ? t("file.signed", { date: day(row.signed_on) }) : t("file.unsigned"), row.notes].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Badge tone={TONE[row.status]}>{t(`contractStatus.${row.status}`)}</Badge>
                </div>
                {manage && row.status === "draft" && <ActionForm action={activateContract.bind(null, row.id)} labels={formLabels} submitLabel={t("file.activate")} variant="ghost" connected quiet />}
                {manage && row.status === "active" && (
                  <div className="flex flex-wrap gap-4">
                    <details>
                      <summary className="cursor-pointer text-caption text-primary-700">{t("file.renew")}</summary>
                      <ActionForm action={renewContract.bind(null, row.id)} labels={formLabels} submitLabel={t("file.renew")} variant="secondary" connected>
                        <div className="grid gap-3 md:grid-cols-2">
                          <Input id={`rn_ref_${row.id}`} name="reference" label={t("file.reference")} maxLength={60} required />
                          <Input id={`rn_end_${row.id}`} name="ends_on" type="date" label={t("file.endsOn")} />
                        </div>
                        <Input id={`rn_note_${row.id}`} name="notes" label={t("leave.note")} maxLength={2000} />
                      </ActionForm>
                    </details>
                    <details>
                      <summary className="cursor-pointer text-caption text-primary-700">{t("file.endContract")}</summary>
                      <ActionForm action={endContract.bind(null, row.id)} labels={formLabels} submitLabel={t("file.endContract")} variant="secondary" connected confirm={t("file.endConfirm")}>
                        <div className="grid gap-3 md:grid-cols-2">
                          <Select id={`ec_st_${row.id}`} name="status" label={t("staff.status")} defaultValue="ended">
                            <option value="ended">{t("contractStatus.ended")}</option>
                            <option value="terminated">{t("contractStatus.terminated")}</option>
                          </Select>
                          <Input id={`ec_on_${row.id}`} name="ends_on" type="date" label={t("file.endsOn")} defaultValue={today} required />
                        </div>
                      </ActionForm>
                    </details>
                  </div>
                )}
              </li>
            ))}
            {data.contracts.length === 0 && <li className="py-2 text-neutral-600">{t("file.noContracts")}</li>}
          </ul>
          {manage && current && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.addContract")}</summary>
              <ActionForm action={addContract.bind(null, e.id)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-3">
                  <Input id="ct_ref" name="reference" label={t("file.reference")} maxLength={60} required />
                  <Select id="ct_kind" name="kind" label={t("file.kind")} defaultValue="permanent">
                    {CONTRACT_KINDS.map((value) => <option key={value} value={value}>{t(`contractKinds.${value}`)}</option>)}
                  </Select>
                  <Select id="ct_status" name="status" label={t("staff.status")} defaultValue="draft">
                    <option value="draft">{t("contractStatus.draft")}</option>
                    <option value="active">{t("contractStatus.active")}</option>
                  </Select>
                  <Input id="ct_from" name="starts_on" type="date" label={t("fields.startDate")} defaultValue={e.start_date} required />
                  <Input id="ct_to" name="ends_on" type="date" label={t("file.endsOn")} />
                  <Input id="ct_prob" name="probation_ends_on" type="date" label={t("file.probationEnds")} />
                  <Input id="ct_hours" name="hours_per_week" type="number" step="0.5" min={0} max={80} label={t("file.hours")} />
                  <Input id="ct_notice" name="notice_days" type="number" min={0} max={365} label={t("file.notice")} />
                  <Input id="ct_signed" name="signed_on" type="date" label={t("file.signedOn")} max={today} />
                </div>
                <Textarea id="ct_notes" name="notes" label={t("leave.note")} maxLength={2000} rows={2} />
              </ActionForm>
            </details>
          )}
        </Panel>

        <Panel title={t("file.documents")} description={t("file.documentsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.documents.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-neutral-900">{row.title}</span>
                  <span className="block text-caption text-neutral-600">{[t(`documentCategories.${row.category}`), row.confidentiality === "pay" ? t("file.payOnly") : null, row.visible_to_employee ? t("file.employeeSees") : t("file.hrOnly"), row.expires_on ? t("file.expires", { date: day(row.expires_on) }) : null, `${Math.max(1, Math.round((row.size_bytes ?? 0) / 1024))}\u00a0Ko`, row.uploaded_by_name].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex items-center gap-3">
                  <OpenFile documentId={row.id} label={t("file.open")} failedLabel={t("file.openFailed")} />
                  {manage && <ActionForm action={removeDocument.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet confirm={t("file.removeConfirm")} />}
                </span>
              </li>
            ))}
            {data.documents.length === 0 && <li className="py-2 text-neutral-600">{t("file.noDocuments")}</li>}
          </ul>
          {manage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.upload")}</summary>
              <ActionForm action={uploadDocument.bind(null, { employeeId: e.id })} labels={formLabels} submitLabel={t("file.uploadSubmit")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-2">
                  <Select id="dc_cat" name="category" label={t("file.category")} defaultValue="contract">
                    {DOCUMENT_CATEGORIES.filter((value) => value !== "payslip").map((value) => <option key={value} value={value}>{t(`documentCategories.${value}`)}</option>)}
                  </Select>
                  <Input id="dc_title" name="title" label={t("fields.title")} maxLength={160} required />
                  <Select id="dc_contract" name="contract_id" label={t("file.forContract")} defaultValue="">
                    <option value="">—</option>
                    {data.contracts.map((row) => <option key={row.id} value={row.id}>{row.reference}</option>)}
                  </Select>
                  <Input id="dc_exp" name="expires_on" type="date" label={t("file.expiresOn")} />
                </div>
                <label className="flex flex-col gap-1 text-body-sm font-medium text-neutral-800">
                  {t("file.file")}
                  <input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required className="text-body-sm" />
                </label>
                <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="visible_to_employee" className="size-4" /> {t("file.letEmployeeSee")}</label>
                <p className="text-caption text-neutral-600">{t("file.uploadNote")}</p>
              </ActionForm>
            </details>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("file.leave", { year: data.year })}>
          <ul className="flex flex-col gap-1 text-body-sm">
            {data.leaveTypes.filter((row) => row.active).map((row) => {
              const left = data.available.get(row.id);
              return <li key={row.id} className="flex justify-between gap-2"><span>{row.name}</span><span className="font-semibold">{left === null || left === undefined ? "—" : t("leave.days", { count: Number(left) })}</span></li>;
            })}
          </ul>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.requests.slice(0, 12).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{typeName.get(row.leave_type_id)} · {day(row.starts_on)} → {day(row.ends_on)} · {t("leave.days", { count: Number(row.days) })}</span>
                <Badge tone={TONE[row.status]}>{t(`leaveStatus.${row.status}`)}</Badge>
              </li>
            ))}
          </ul>
          {manage && current && data.leaveTypes.length > 0 && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("leave.forSomeone")}</summary>
              <ActionForm action={requestLeave} labels={formLabels} submitLabel={t("leave.submit")} variant="secondary" connected resetOnSuccess>
                <input type="hidden" name="employee_id" value={e.id} />
                <div className="grid gap-3 md:grid-cols-3">
                  <Select id="fl_type" name="leave_type_id" label={t("leave.type")} defaultValue={data.leaveTypes.find((row) => row.active)?.id}>
                    {data.leaveTypes.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  <Input id="fl_from" name="starts_on" type="date" label={t("leave.from")} required />
                  <Input id="fl_to" name="ends_on" type="date" label={t("leave.to")} required />
                </div>
                <Input id="fl_reason" name="reason" label={t("leave.reason")} maxLength={500} />
                <p className="text-caption text-neutral-600">{t("leave.sickNote")}</p>
              </ActionForm>
            </details>
          )}
          <p className="text-caption text-neutral-600">{t("file.attendanceSummary", { present: data.attendance.filter((row) => ["present", "late", "remote", "mission"].includes(row.status)).length, absent: data.attendance.filter((row) => row.status === "absent").length })}</p>
        </Panel>

        <Panel title={t("file.performance")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.objectives.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-neutral-900">{row.title}</span>
                  <span className="block text-caption text-neutral-600">{[row.measure, row.weight ? `${row.weight}\u00a0%` : null, row.due_on ? t("file.due", { date: day(row.due_on) }) : null, row.cycle_id ? cycleName.get(row.cycle_id) : null].filter(Boolean).join(" · ")}</span>
                </span>
                {manage ? (
                  <ActionForm action={setObjectiveStatus.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected quiet>
                    <Select id={`os_${row.id}`} name="status" label={t("staff.status")} defaultValue={row.status}>
                      {OBJECTIVE_STATUSES.map((value) => <option key={value} value={value}>{t(`objectiveStatus.${value}`)}</option>)}
                    </Select>
                  </ActionForm>
                ) : <Badge tone="neutral">{t(`objectiveStatus.${row.status}`)}</Badge>}
              </li>
            ))}
            {data.objectives.length === 0 && <li className="py-2 text-neutral-600">{t("file.noObjectives")}</li>}
          </ul>
          {manage && current && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.addObjective")}</summary>
              <ActionForm action={addObjective.bind(null, e.id)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                <Input id="ob_title" name="title" label={t("fields.title")} minLength={3} maxLength={200} required />
                <div className="grid gap-3 md:grid-cols-3">
                  <Input id="ob_measure" name="measure" label={t("file.measure")} maxLength={500} />
                  <Input id="ob_weight" name="weight" type="number" min={1} max={100} label={t("file.weight")} />
                  <Input id="ob_due" name="due_on" type="date" label={t("file.dueOn")} />
                  <Select id="ob_cycle" name="cycle_id" label={t("file.cycle")} defaultValue={data.cycles.find((row) => row.status !== "closed")?.id ?? ""}>
                    <option value="">—</option>
                    {data.cycles.filter((row) => row.status !== "closed").map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                </div>
              </ActionForm>
            </details>
          )}
          {data.reviews.map((row) => (
            <div key={row.id} className="rounded-md border border-neutral-200 p-3 text-body-sm">
              <p className="font-medium">{cycleName.get(row.cycle_id) ?? "—"} · <Badge tone={row.status === "acknowledged" || row.status === "reviewed" ? "success" : "warning"}>{t(`reviewStatus.${row.status}`)}</Badge>{row.rating ? ` · ${row.rating}/5` : ""}</p>
              {row.self_assessment && <p className="mt-1 whitespace-pre-line text-neutral-700"><span className="font-medium">{t("file.selfAssessment")}</span> {row.self_assessment}</p>}
              {row.manager_assessment && <p className="mt-1 whitespace-pre-line text-neutral-700"><span className="font-medium">{t("file.managerAssessment")}</span> {row.manager_assessment}</p>}
              {row.development_plan && <p className="mt-1 whitespace-pre-line text-neutral-700"><span className="font-medium">{t("file.plan")}</span> {row.development_plan}</p>}
              {row.employee_comment && <p className="mt-1 text-neutral-700"><span className="font-medium">{t("file.employeeComment")}</span> {row.employee_comment}</p>}
            </div>
          ))}
          {manage && openReviews.map((row) => (
            <details key={`w_${row.id}`}>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.writeReview", { cycle: cycleName.get(row.cycle_id) ?? "—" })}</summary>
              <ActionForm action={writeManagerReview.bind(null, row.id)} labels={formLabels} submitLabel={t("file.giveReview")} variant="secondary" connected confirm={t("file.giveConfirm")}>
                <Textarea id={`mr_a_${row.id}`} name="assessment" label={t("file.managerAssessment")} minLength={10} maxLength={4000} rows={3} required />
                <div className="grid gap-3 md:grid-cols-2">
                  <Input id={`mr_r_${row.id}`} name="rating" type="number" min={1} max={5} label={t("performance.rating")} required />
                  <label className="flex items-center gap-2 self-end text-body-sm"><input type="checkbox" name="promotion" className="size-4" /> {t("performance.promotion")}</label>
                </div>
                <Textarea id={`mr_s_${row.id}`} name="strengths" label={t("file.strengths")} maxLength={2000} rows={2} />
                <Textarea id={`mr_i_${row.id}`} name="improvements" label={t("file.improvements")} maxLength={2000} rows={2} />
                <Textarea id={`mr_p_${row.id}`} name="plan" label={t("file.plan")} maxLength={3000} rows={2} />
              </ActionForm>
            </details>
          ))}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("file.training")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.training.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-neutral-900">{row.title}</span>
                    <span className="block text-caption text-neutral-600">{[t(`trainingKinds.${row.kind}`), row.provider, row.completed_on ? t("file.completed", { date: day(row.completed_on) }) : null, row.expires_on ? t("file.expires", { date: day(row.expires_on) }) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Badge tone={row.status === "completed" ? (row.expires_on && row.expires_on < today ? "warning" : "success") : "neutral"}>{t(`trainingStatus.${row.status}`)}</Badge>
                </div>
                {manage && row.status !== "completed" && row.status !== "cancelled" && (
                  <ActionForm action={completeTraining.bind(null, row.id)} labels={formLabels} submitLabel={t("file.markDone")} variant="ghost" connected quiet>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Input id={`td_c_${row.id}`} name="completed_on" type="date" label={t("file.completedOn")} max={today} required />
                      <Input id={`td_e_${row.id}`} name="expires_on" type="date" label={t("file.expiresOn")} />
                    </div>
                  </ActionForm>
                )}
              </li>
            ))}
            {data.training.length === 0 && <li className="py-2 text-neutral-600">{t("file.noTraining")}</li>}
          </ul>
          {manage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.addTraining")}</summary>
              <ActionForm action={addTraining.bind(null, e.id)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-2">
                  <Input id="tn_title" name="title" label={t("fields.title")} minLength={3} maxLength={160} required />
                  <Select id="tn_kind" name="kind" label={t("training.kind")} defaultValue="mandatory">
                    {TRAINING_KINDS.map((value) => <option key={value} value={value}>{t(`trainingKinds.${value}`)}</option>)}
                  </Select>
                  <Select id="tn_req" name="requirement_id" label={t("file.requirement")} defaultValue="">
                    <option value="">—</option>
                    {data.requirements.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
                  </Select>
                  <Select id="tn_prog" name="programme_id" label={t("training.programme")} defaultValue="">
                    <option value="">—</option>
                    {data.programmes.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
                  </Select>
                  <Input id="tn_prov" name="provider" label={t("file.provider")} maxLength={160} />
                  <Select id="tn_status" name="status" label={t("staff.status")} defaultValue="planned">
                    {TRAINING_STATUSES.map((value) => <option key={value} value={value}>{t(`trainingStatus.${value}`)}</option>)}
                  </Select>
                  <Input id="tn_start" name="starts_on" type="date" label={t("fields.startDate")} />
                  <Input id="tn_done" name="completed_on" type="date" label={t("file.completedOn")} max={today} />
                  <Input id="tn_exp" name="expires_on" type="date" label={t("file.expiresOn")} />
                </div>
                <Input id="tn_note" name="note" label={t("leave.note")} maxLength={1000} />
              </ActionForm>
            </details>
          )}
        </Panel>

        {payroll && (
          <Panel title={t("file.pay")} description={t("file.payBody")}>
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.salaries.map((row) => (
                <li key={row.id} className="py-2">
                  <span className="font-medium text-neutral-900">{money(row.base_amount, row.currency)}</span>{row.grade ? ` · ${row.grade}` : ""}
                  <span className="block text-caption text-neutral-600">{[t("file.from", { date: day(row.effective_from) }), row.reason, row.set_by_name].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
              {data.salaries.length === 0 && <li className="py-2 text-neutral-600">{t("file.noSalary")}</li>}
            </ul>
            {data.overrides.length > 0 && (
              <ul className="text-caption text-neutral-700">
                {data.overrides.map((row) => <li key={row.id}>{componentName.get(row.component_id) ?? "—"}: {formatNumber(Number(row.value), locale)} · {day(row.from_date)}{row.to_date ? ` → ${day(row.to_date)}` : ""}</li>)}
              </ul>
            )}
            {current && (
              <div className="flex flex-col gap-3">
                <details>
                  <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.addSalary")}</summary>
                  <ActionForm action={addSalary.bind(null, e.id)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Input id="sl_amt" name="base_amount" type="number" step="0.01" min={0} label={t("payroll.base")} required />
                      <Select id="sl_cur" name="currency" label={t("file.currency")} defaultValue="USD">
                        {CURRENCIES.map((value) => <option key={value} value={value}>{value}</option>)}
                      </Select>
                      <Input id="sl_grade" name="grade" label={t("file.grade")} maxLength={40} />
                      <Input id="sl_from" name="effective_from" type="date" label={t("file.fromDate")} required />
                    </div>
                    <Input id="sl_reason" name="reason" label={t("file.reason")} maxLength={300} />
                    <p className="text-caption text-neutral-600">{t("file.salaryNote")}</p>
                  </ActionForm>
                </details>
                {data.components.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("file.addOverride")}</summary>
                    <ActionForm action={addEmployeeComponent.bind(null, e.id)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Select id="ov_comp" name="component_id" label={t("payroll.components")} defaultValue={data.components[0]?.id}>
                          {data.components.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                        </Select>
                        <Input id="ov_val" name="value" type="number" step="0.01" min={0} label={t("payroll.value")} required />
                        <Input id="ov_from" name="from_date" type="date" label={t("file.fromDate")} required />
                        <Input id="ov_to" name="to_date" type="date" label={t("file.toDate")} />
                      </div>
                    </ActionForm>
                  </details>
                )}
              </div>
            )}
            {data.payslips.length > 0 && (
              <ul className="text-caption text-neutral-700">
                {data.payslips.map((row) => <li key={row.id}>{row.period}: {t("payroll.net")} {money(row.net, row.currency)}</li>)}
              </ul>
            )}
          </Panel>
        )}
      </div>

      {manage && current && (
        <Panel title={t("file.departure")} description={t("file.departureBody")}>
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-danger-ink">{t("file.recordDeparture")}</summary>
            <ActionForm action={recordDeparture.bind(null, e.id)} labels={formLabels} submitLabel={t("file.recordDeparture")} variant="secondary" connected confirm={t("file.departureConfirm")}>
              <div className="grid gap-3 md:grid-cols-2">
                <Input id="dp_end" name="end_date" type="date" label={t("file.lastDay")} required />
                <Select id="dp_reason" name="reason" label={t("file.reason")} defaultValue="resigned">
                  {END_REASONS.map((value) => <option key={value} value={value}>{t(`endReasons.${value}`)}</option>)}
                </Select>
              </div>
              <Input id="dp_note" name="note" label={t("leave.note")} maxLength={500} />
            </ActionForm>
          </details>
        </Panel>
      )}
    </>
  );
}

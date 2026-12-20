import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import {
  addCandidate,
  addHoliday,
  cancelAppointment,
  decideAppointment,
  evaluateInterview,
  proposeAppointment,
  registerEmployee,
  removeHoliday,
  saveDepartment,
  saveHrSettings,
  savePosition,
  saveVacancy,
  scheduleInterview,
  setCandidateStatus,
  setPositionActive,
  setUpHr,
} from "./actions";
import { APPOINTMENT_KINDS, CANDIDATE_STATUSES, CATEGORIES, daysUntil, EMPLOYEE_STATUSES, RECOMMENDATIONS, VACANCY_STATUSES } from "./model";
import type { loadHr } from "./queries";

type Data = NonNullable<Awaited<ReturnType<typeof loadHr>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
export interface ViewContext {
  access: MembersAccess;
  data: Data;
  locale: Locale;
  today: string;
  year: number;
  formLabels: Labels;
  timeZone: string;
  query: Record<string, string | string[] | undefined>;
  people: { id: string; name: string; branch_id: string; has_login: boolean; profile_id: string | null }[];
}
const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { active: "success", probation: "info", suspended: "warning", left: "neutral" };

export async function OverviewView({ data, locale, today, access }: ViewContext) {
  const t = await getTranslations("hr");
  const d = data.dashboard;
  if (!d) return <Notice tone="info">{t("overview.none")}</Notice>;
  const number = (value: number) => formatNumber(value, locale);
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const departmentName = new Map(data.departments.map((row) => [row.id, row.name]));
  const trainingShare = d.training_required ? Math.round((d.training_done * 100) / d.training_required) : null;
  const reviewTotal = Object.values(d.reviews.by_status).reduce((sum, value) => sum + value, 0);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-6 [&>*]:min-w-0">
        <Kpi label={t("kpi.total")} value={number(d.total)} note={d.probation ? t("kpi.probation", { count: d.probation }) : undefined} />
        <Kpi label={t("kpi.onLeave")} value={number(d.on_leave_today)} note={d.leave_waiting ? t("kpi.leaveWaiting", { count: d.leave_waiting }) : undefined} tone={d.leave_waiting ? "warn" : "neutral"} />
        <Kpi label={t("kpi.annualLeft")} value={number(d.annual_left)} note={t("kpi.days")} />
        <Kpi label={t("kpi.contracts")} value={number(d.contracts_ending.length)} note={d.no_contract ? t("kpi.noContract", { count: d.no_contract }) : undefined} tone={d.contracts_ending.length ? "warn" : "good"} />
        <Kpi label={t("kpi.training")} value={trainingShare === null ? "—" : `${trainingShare}\u00a0%`} note={t("kpi.trainingNote", { done: d.training_done, required: d.training_required })} tone={trainingShare !== null && trainingShare < 80 ? "warn" : "neutral"} />
        <Kpi label={t("kpi.reviews")} value={reviewTotal ? `${number((d.reviews.by_status.reviewed ?? 0) + (d.reviews.by_status.acknowledged ?? 0))}/${number(reviewTotal)}` : "—"} note={d.reviews.cycle ?? t("kpi.noCycle")} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("overview.byDepartment")}>
          <HBars rows={d.by_department.map((row) => ({ label: row.department_id ? (departmentName.get(row.department_id) ?? "—") : t("overview.noDepartment"), value: row.count }))} format={number} />
        </Panel>
        <Panel title={t("overview.byBranch")}>
          <HBars rows={d.by_branch.map((row) => ({ label: branchName.get(row.branch_id) ?? "—", value: row.count }))} format={number} />
        </Panel>
        <Panel title={t("overview.byCategory")}>
          <HBars rows={CATEGORIES.filter((key) => d.by_category[key]).map((key) => ({ label: t(`categories.${key}`), value: d.by_category[key] }))} format={number} />
        </Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("overview.contracts")} description={t("overview.contractsBody")}>
          {d.contracts_ending.length === 0 ? <p className="text-body-sm text-neutral-600">{t("overview.noContracts")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {d.contracts_ending.map((row) => (
                <li key={row.contract_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  {row.name ? <Link href={`/app/hr/${row.employee_id}`} className="font-medium text-neutral-900 hover:text-primary-700">{row.name}</Link> : <span>{t("overview.someone")}</span>}
                  <Badge tone={daysUntil(row.ends_on, today) < 0 ? "danger" : "warning"}>{daysUntil(row.ends_on, today) < 0 ? t("overview.ended", { date: formatDayAndMonth(row.ends_on, locale) }) : t("overview.endsIn", { count: daysUntil(row.ends_on, today) })}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("overview.waiting")}>
          <ul className="flex flex-col gap-2 text-body-sm">
            <li className="flex justify-between gap-2"><span>{t("overview.waitingLeave")}</span><Link href="/app/hr?tab=leave" className="font-semibold text-primary-700">{number(d.leave_waiting)}</Link></li>
            <li className="flex justify-between gap-2"><span>{t("overview.waitingAppointments")}</span><Link href="/app/hr?tab=recruitment" className="font-semibold text-primary-700">{number(d.appointments_waiting)}</Link></li>
            <li className="flex justify-between gap-2"><span>{t("overview.vacancies")}</span><Link href="/app/hr?tab=recruitment" className="font-semibold text-primary-700">{number(d.vacancies_open)}</Link></li>
            <li className="flex justify-between gap-2"><span>{t("overview.suspended")}</span><span className="font-semibold">{number(d.suspended)}</span></li>
          </ul>
        </Panel>
      </div>
    </>
  );
}

export async function StaffView({ access, data, locale, formLabels, query, people }: ViewContext) {
  const t = await getTranslations("hr");
  const manageBranches = access.branchesFor("hr.manage");
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const positionTitle = new Map(data.positions.map((row) => [row.id, row.title]));
  const departmentName = new Map(data.departments.map((row) => [row.id, row.name]));
  const search = typeof query.q === "string" ? query.q.trim().toLowerCase() : "";
  const status = typeof query.status === "string" && (EMPLOYEE_STATUSES as readonly string[]).includes(query.status) ? query.status : "current";
  const rows = data.staff.filter((row) => (status === "current" ? row.status !== "left" : row.status === status) && (!search || `${row.first_name} ${row.last_name} ${row.employee_number}`.toLowerCase().includes(search)));
  return (
    <>
      <Panel title={t("staff.title", { count: rows.length })}>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="staff" />
          <div className="min-w-48 flex-1"><Input id="sq" name="q" label={t("staff.search")} defaultValue={typeof query.q === "string" ? query.q : ""} maxLength={60} /></div>
          <Select id="ss" name="status" label={t("staff.status")} defaultValue={status}>
            <option value="current">{t("staff.current")}</option>
            {EMPLOYEE_STATUSES.map((value) => <option key={value} value={value}>{t(`statuses.${value}`)}</option>)}
          </Select>
          <button type="submit" className={buttonClasses("secondary")}>{t("staff.filter")}</button>
        </form>
        {rows.length === 0 ? <p className="text-body-sm text-neutral-600">{t("staff.none")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-body-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("staff.name")}</th>
                  <th className="px-3 py-2 font-medium">{t("fields.position")}</th>
                  <th className="px-3 py-2 font-medium">{t("fields.branch")}</th>
                  <th className="px-3 py-2 font-medium">{t("fields.supervisor")}</th>
                  <th className="px-3 py-2 font-medium">{t("fields.category")}</th>
                  <th className="py-2 pl-3 font-medium">{t("staff.status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2 pr-3"><Link href={`/app/hr/${row.id}`} className="font-medium text-neutral-900 hover:text-primary-700">{row.first_name} {row.last_name}</Link><span className="block text-caption text-neutral-600">{row.employee_number}</span></td>
                    <td className="px-3 py-2">{row.position_id ? positionTitle.get(row.position_id) : "—"}<span className="block text-caption text-neutral-600">{row.department_id ? departmentName.get(row.department_id) : ""}</span></td>
                    <td className="px-3 py-2">{branchName.get(row.branch_id) ?? "—"}</td>
                    <td className="px-3 py-2">{row.supervisor_employee_id ? data.staffName.get(row.supervisor_employee_id) : "—"}</td>
                    <td className="px-3 py-2">{t(`categories.${row.category}`)}</td>
                    <td className="py-2 pl-3"><Badge tone={STATUS_TONE[row.status]}>{t(`statuses.${row.status}`)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {manageBranches.length > 0 && (
        <Panel title={t("staff.register")} description={t("staff.registerBody")}>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value="staff" />
            <div className="min-w-48 flex-1"><Input id="pq" name="pq" label={t("staff.findMember")} defaultValue={typeof query.pq === "string" ? query.pq : ""} minLength={2} maxLength={60} /></div>
            <button type="submit" className={buttonClasses("secondary")}>{t("staff.find")}</button>
          </form>
          <ActionForm action={registerEmployee} labels={formLabels} submitLabel={t("staff.registerSubmit")} connected resetOnSuccess>
            {people.length > 0 && (
              <Select id="re_link" name="link" label={t("staff.link")} defaultValue="">
                <option value="">{t("staff.noLink")}</option>
                {people.map((person) => <option key={person.id} value={`${person.id}:${person.profile_id ?? ""}`}>{person.name}{person.has_login ? ` · ${t("staff.hasLogin")}` : ""}</option>)}
              </Select>
            )}
            <div className="grid gap-3 md:grid-cols-3">
              <Input id="re_first" name="first_name" label={t("fields.firstName")} maxLength={80} required />
              <Input id="re_last" name="last_name" label={t("fields.lastName")} maxLength={80} required />
              <Input id="re_other" name="other_names" label={t("fields.otherNames")} maxLength={120} />
              <Input id="re_phone" name="phone" type="tel" label={t("fields.phone")} maxLength={40} />
              <Input id="re_email" name="email" type="email" label={t("fields.email")} maxLength={200} />
              <Input id="re_address" name="address" label={t("fields.address")} maxLength={300} />
              <Select id="re_branch" name="branch_id" label={t("fields.branch")} defaultValue={manageBranches[0]?.id} required>
                {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
              <Select id="re_pos" name="position_id" label={t("fields.position")} defaultValue="">
                <option value="">—</option>
                {data.positions.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
              </Select>
              <Select id="re_sup" name="supervisor_employee_id" label={t("fields.supervisor")} defaultValue="">
                <option value="">—</option>
                {data.staff.filter((row) => row.status !== "left").map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name}</option>)}
              </Select>
              <Select id="re_cat" name="category" label={t("fields.category")} defaultValue="full_time">
                {CATEGORIES.map((value) => <option key={value} value={value}>{t(`categories.${value}`)}</option>)}
              </Select>
              <Input id="re_start" name="start_date" type="date" label={t("fields.startDate")} required />
            </div>
            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="probation" className="size-4" /> {t("staff.onProbation")}</label>
          </ActionForm>
          <p className="text-caption text-neutral-600">{t("staff.registerNote", { date: formatLongDate(new Date(), locale, "UTC") })}</p>
        </Panel>
      )}
    </>
  );
}

export async function StructureView({ access, data, formLabels }: ViewContext) {
  const t = await getTranslations("hr");
  const manage = access.branchesFor("hr.manage").length > 0;
  const holders = new Map<string, string[]>();
  for (const row of data.staff) if (row.position_id && row.status !== "left") holders.set(row.position_id, [...(holders.get(row.position_id) ?? []), `${row.first_name} ${row.last_name}`]);
  const departmentName = new Map(data.departments.map((row) => [row.id, row.name]));
  const children = (parent: string | null) => data.positions.filter((row) => row.active && row.reports_to_position_id === parent);
  const tree = (parent: string | null, depth: number): React.ReactNode => {
    const rows = children(parent);
    if (rows.length === 0 || depth > 12) return null;
    return (
      <ul className={depth === 0 ? "flex flex-col gap-2" : "mt-2 flex flex-col gap-2 border-l-2 border-neutral-200 pl-4"}>
        {rows.map((row) => (
          <li key={row.id}>
            <div className="rounded-md border border-neutral-200 bg-neutral-0 p-2 text-body-sm">
              <span className="font-medium text-neutral-900">{row.title}</span>
              {row.is_leadership && <span className="ml-1"><Badge tone="info">{t("structure.leadership")}</Badge></span>}
              <span className="block text-caption text-neutral-600">{[departmentName.get(row.department_id), (holders.get(row.id) ?? []).join(", ") || t("structure.vacant")].filter(Boolean).join(" · ")}</span>
            </div>
            {tree(row.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  };
  return (
    <>
      <Panel title={t("structure.chart")} description={t("structure.chartBody")}>
        {data.positions.length === 0 ? <p className="text-body-sm text-neutral-600">{t("structure.noPositions")}</p> : tree(null, 0)}
      </Panel>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("structure.departments")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.departments.map((row) => (
              <li key={row.id} className="py-2">
                <span className="font-medium text-neutral-900">{row.name}</span>
                {row.parent_id && <span className="text-neutral-600"> · {departmentName.get(row.parent_id)}</span>}
                {row.description && <span className="block text-caption text-neutral-600">{row.description}</span>}
              </li>
            ))}
            {data.departments.length === 0 && <li className="py-2 text-neutral-600">{t("structure.noDepartments")}</li>}
          </ul>
          {manage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("structure.addDepartment")}</summary>
              <ActionForm action={saveDepartment.bind(null, null)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-2">
                  <Input id="dp_name" name="name" label={t("fields.name")} minLength={2} maxLength={120} required />
                  <Select id="dp_parent" name="parent_id" label={t("structure.parent")} defaultValue="">
                    <option value="">—</option>
                    {data.departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  <Select id="dp_branch" name="branch_id" label={t("fields.branch")} defaultValue="">
                    <option value="">{t("wholeChurch")}</option>
                    {access.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </Select>
                </div>
                <Textarea id="dp_desc" name="description" label={t("fields.description")} maxLength={2000} rows={2} />
              </ActionForm>
            </details>
          )}
        </Panel>
        <Panel title={t("structure.positions")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.positions.map((row) => (
              <li key={row.id} className={`py-2 ${row.active ? "" : "opacity-60"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span>
                    <span className="font-medium text-neutral-900">{row.title}</span>
                    <span className="block text-caption text-neutral-600">{[departmentName.get(row.department_id), row.reports_to_position_id ? t("structure.reportsTo", { title: data.positions.find((p) => p.id === row.reports_to_position_id)?.title ?? "—" }) : null, t("structure.headcount", { count: row.headcount })].filter(Boolean).join(" · ")}</span>
                  </span>
                  {manage && <ActionForm action={setPositionActive.bind(null, row.id, !row.active)} labels={formLabels} submitLabel={row.active ? t("structure.archive") : t("structure.restore")} variant="ghost" connected quiet />}
                </div>
                {row.job_description && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-caption text-primary-700">{t("structure.jobDescription")}</summary>
                    <p className="whitespace-pre-line text-body-sm text-neutral-800">{row.job_description}</p>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {manage && data.departments.length > 0 && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("structure.addPosition")}</summary>
              <ActionForm action={savePosition.bind(null, null)} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-2">
                  <Input id="ps_title" name="title" label={t("fields.title")} minLength={2} maxLength={120} required />
                  <Select id="ps_dept" name="department_id" label={t("fields.department")} defaultValue={data.departments[0]?.id} required>
                    {data.departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  <Select id="ps_rep" name="reports_to_position_id" label={t("structure.reportsToLabel")} defaultValue="">
                    <option value="">—</option>
                    {data.positions.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
                  </Select>
                  <Input id="ps_count" name="headcount" type="number" min={1} max={500} label={t("structure.headcountLabel")} defaultValue="1" required />
                </div>
                <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="is_leadership" className="size-4" /> {t("structure.isLeadership")}</label>
                <Textarea id="ps_desc" name="job_description" label={t("structure.jobDescription")} maxLength={6000} rows={4} />
              </ActionForm>
            </details>
          )}
        </Panel>
      </div>
    </>
  );
}

export async function RecruitmentView({ access, data, locale, today, formLabels, query }: ViewContext) {
  const t = await getTranslations("hr");
  const manageBranches = access.branchesFor("hr.manage");
  const approve = access.can("hr.approve");
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const positionTitle = new Map(data.positions.map((row) => [row.id, row.title]));
  const vacancyId = typeof query.v === "string" ? query.v : null;
  const vacancy = data.vacancies.find((row) => row.id === vacancyId) ?? null;
  const day = (value: string) => formatDayAndMonth(value, locale);
  const waiting = data.appointments.filter((row) => row.status === "submitted");
  return (
    <>
      <Panel title={t("recruitment.appointments")} description={t("recruitment.appointmentsBody")}>
        {data.appointments.length === 0 ? <p className="text-body-sm text-neutral-600">{t("recruitment.noAppointments")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.appointments.slice(0, 20).map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-neutral-900">{t(`appointmentKinds.${row.kind}`)} · {positionTitle.get(row.position_id)}</span>
                    <span className="block text-caption text-neutral-600">{[row.employee_id ? data.staffName.get(row.employee_id) : null, branchName.get(row.branch_id), t("recruitment.from", { date: day(row.starts_on) }), t("recruitment.proposedBy", { name: row.proposed_by_name ?? "—" })].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Badge tone={row.status === "approved" ? "success" : row.status === "submitted" ? "warning" : row.status === "returned" ? "danger" : "neutral"}>{t(`appointmentStatus.${row.status}`)}</Badge>
                </div>
                <p className="text-neutral-800">{row.justification}</p>
                {row.decision_note && <p className="text-caption text-neutral-600">{row.decided_by_name} : {row.decision_note}</p>}
                {row.status === "submitted" && (
                  <div className="flex flex-wrap items-end gap-2">
                    {approve && row.proposed_by !== access.userId && (
                      <ActionForm action={decideAppointment.bind(null, row.id)} labels={formLabels} submitLabel={t("recruitment.record")} variant="secondary" connected>
                        <div className="grid gap-3 md:grid-cols-2">
                          <Select id={`ad_${row.id}`} name="decision" label={t("recruitment.decision")} defaultValue="approved">
                            <option value="approved">{t("recruitment.approve")}</option>
                            <option value="returned">{t("recruitment.return")}</option>
                          </Select>
                          <Input id={`an_${row.id}`} name="note" label={t("recruitment.note")} maxLength={1000} />
                        </div>
                      </ActionForm>
                    )}
                    {approve && row.proposed_by === access.userId && <p className="text-caption text-neutral-600">{t("recruitment.notYours")}</p>}
                    {manageBranches.some((branch) => branch.id === row.branch_id) && <ActionForm action={cancelAppointment.bind(null, row.id)} labels={formLabels} submitLabel={t("recruitment.cancel")} variant="ghost" connected quiet />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {waiting.length > 0 && !approve && <p className="text-caption text-neutral-600">{t("recruitment.waitingApprover")}</p>}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("recruitment.vacancies")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.vacancies.map((row) => (
              <li key={row.id} className="py-2">
                <Link href={`/app/hr?tab=recruitment&v=${row.id}`} aria-current={row.id === vacancyId ? "page" : undefined} className="font-medium text-neutral-900 hover:text-primary-700">{row.title}</Link>
                <span className="block text-caption text-neutral-600">{[positionTitle.get(row.position_id), branchName.get(row.branch_id), row.closes_on ? t("recruitment.closes", { date: day(row.closes_on) }) : null].filter(Boolean).join(" · ")}</span>
                <Badge tone={row.status === "open" ? "success" : row.status === "filled" ? "info" : "neutral"}>{t(`vacancyStatus.${row.status}`)}</Badge>
              </li>
            ))}
            {data.vacancies.length === 0 && <li className="py-2 text-neutral-600">{t("recruitment.noVacancies")}</li>}
          </ul>
          {manageBranches.length > 0 && data.positions.length > 0 && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("recruitment.newVacancy")}</summary>
              <ActionForm action={saveVacancy.bind(null, null)} labels={formLabels} submitLabel={t("recruitment.create")} variant="secondary" connected resetOnSuccess>
                <Input id="vc_title" name="title" label={t("fields.title")} minLength={3} maxLength={160} required />
                <div className="grid gap-3 md:grid-cols-2">
                  <Select id="vc_pos" name="position_id" label={t("fields.position")} defaultValue={data.positions[0]?.id} required>
                    {data.positions.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
                  </Select>
                  <Select id="vc_branch" name="branch_id" label={t("fields.branch")} defaultValue={manageBranches[0]?.id} required>
                    {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </Select>
                  <Input id="vc_open" name="openings" type="number" min={1} max={100} label={t("recruitment.openings")} defaultValue="1" required />
                  <Input id="vc_close" name="closes_on" type="date" label={t("recruitment.closesOn")} min={today} />
                  <Select id="vc_status" name="status" label={t("staff.status")} defaultValue="open">
                    {VACANCY_STATUSES.filter((value) => value === "draft" || value === "open").map((value) => <option key={value} value={value}>{t(`vacancyStatus.${value}`)}</option>)}
                  </Select>
                </div>
                <Textarea id="vc_desc" name="description" label={t("fields.description")} maxLength={4000} rows={3} />
                <Textarea id="vc_req" name="requirements" label={t("recruitment.requirements")} maxLength={4000} rows={3} />
              </ActionForm>
            </details>
          )}
        </Panel>

        <Panel title={vacancy ? vacancy.title : t("recruitment.candidates")} description={vacancy ? t("recruitment.candidatesBody") : t("recruitment.pickVacancy")} className="xl:col-span-2">
          {vacancy && (
            <>
              {vacancy.requirements && <p className="whitespace-pre-line text-body-sm text-neutral-700">{vacancy.requirements}</p>}
              {manageBranches.some((branch) => branch.id === vacancy.branch_id) && (
                <ActionForm action={saveVacancy.bind(null, vacancy.id)} labels={formLabels} submitLabel={t("recruitment.setStatus")} variant="ghost" connected quiet>
                  <input type="hidden" name="title" value={vacancy.title} />
                  <input type="hidden" name="position_id" value={vacancy.position_id} />
                  <input type="hidden" name="branch_id" value={vacancy.branch_id} />
                  <input type="hidden" name="openings" value={vacancy.openings} />
                  <input type="hidden" name="closes_on" value={vacancy.closes_on ?? ""} />
                  <input type="hidden" name="description" value={vacancy.description ?? ""} />
                  <input type="hidden" name="requirements" value={vacancy.requirements ?? ""} />
                  <Select id="vs_status" name="status" label={t("staff.status")} defaultValue={vacancy.status}>
                    {VACANCY_STATUSES.map((value) => <option key={value} value={value}>{t(`vacancyStatus.${value}`)}</option>)}
                  </Select>
                </ActionForm>
              )}
              {data.candidates.length === 0 ? <p className="text-body-sm text-neutral-600">{t("recruitment.noCandidates")}</p> : (
                <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                  {data.candidates.map((row) => {
                    const interviews = data.interviews.filter((item) => item.candidate_id === row.id);
                    const pending = data.appointments.some((item) => item.candidate_id === row.id && item.status === "submitted");
                    return (
                      <li key={row.id} className="flex flex-col gap-2 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span>
                            <span className="font-medium text-neutral-900">{row.full_name}</span>
                            <span className="block text-caption text-neutral-600">{[row.phone, row.email, row.source, t("recruitment.applied", { date: day(row.applied_on) })].filter(Boolean).join(" · ")}</span>
                          </span>
                          <Badge tone={row.status === "appointed" ? "success" : row.status === "rejected" || row.status === "withdrawn" ? "neutral" : "info"}>{t(`candidateStatus.${row.status}`)}</Badge>
                        </div>
                        {row.notes && <p className="text-neutral-700">{row.notes}</p>}
                        {interviews.map((item) => (
                          <div key={item.id} className="rounded-md border border-neutral-200 p-2">
                            <p className="font-medium">{t("recruitment.interview")} · {formatDayAndMonth(item.scheduled_at.slice(0, 10), locale)} {item.scheduled_at.slice(11, 16)}{item.place ? ` · ${item.place}` : ""}</p>
                            {item.status === "done" ? (
                              <p className="text-neutral-700">{t("recruitment.score", { score: item.score ?? 0 })} · {t(`recommendations.${item.recommendation}`)}{item.notes ? ` · ${item.notes}` : ""}{item.evaluated_by ? ` (${item.evaluated_by})` : ""}</p>
                            ) : (
                              <details>
                                <summary className="cursor-pointer text-caption text-primary-700">{t("recruitment.evaluate")}</summary>
                                <ActionForm action={evaluateInterview.bind(null, item.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                                  <div className="grid gap-3 md:grid-cols-3">
                                    <Input id={`ev_s_${item.id}`} name="score" type="number" min={1} max={5} label={t("recruitment.scoreLabel")} required />
                                    <Select id={`ev_r_${item.id}`} name="recommendation" label={t("recruitment.recommendation")} defaultValue="appoint">
                                      {RECOMMENDATIONS.map((value) => <option key={value} value={value}>{t(`recommendations.${value}`)}</option>)}
                                    </Select>
                                    <Input id={`ev_b_${item.id}`} name="evaluated_by" label={t("recruitment.panel")} maxLength={160} />
                                  </div>
                                  <Textarea id={`ev_n_${item.id}`} name="notes" label={t("recruitment.notes")} maxLength={3000} rows={2} />
                                </ActionForm>
                              </details>
                            )}
                          </div>
                        ))}
                        {!["appointed", "rejected", "withdrawn"].includes(row.status) && (
                          <div className="flex flex-wrap gap-3">
                            <details>
                              <summary className="cursor-pointer text-caption text-primary-700">{t("recruitment.schedule")}</summary>
                              <ActionForm action={scheduleInterview.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected resetOnSuccess>
                                <div className="grid gap-3 md:grid-cols-3">
                                  <Input id={`iv_d_${row.id}`} name="scheduled_at" type="datetime-local" label={t("recruitment.when")} required />
                                  <Input id={`iv_p_${row.id}`} name="place" label={t("recruitment.place")} maxLength={200} />
                                  <Input id={`iv_m_${row.id}`} name="panel" label={t("recruitment.panel")} maxLength={500} />
                                </div>
                              </ActionForm>
                            </details>
                            <details>
                              <summary className="cursor-pointer text-caption text-primary-700">{t("recruitment.changeStatus")}</summary>
                              <ActionForm action={setCandidateStatus.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                                <Select id={`cs_${row.id}`} name="status" label={t("staff.status")} defaultValue={row.status}>
                                  {CANDIDATE_STATUSES.filter((value) => value !== "appointed").map((value) => <option key={value} value={value}>{t(`candidateStatus.${value}`)}</option>)}
                                </Select>
                              </ActionForm>
                            </details>
                            {!pending && ["shortlisted", "interview", "selected"].includes(row.status) && (
                              <details>
                                <summary className="cursor-pointer text-caption font-semibold text-primary-700">{t("recruitment.propose")}</summary>
                                <ActionForm action={proposeAppointment} labels={formLabels} submitLabel={t("recruitment.proposeSubmit")} connected>
                                  <input type="hidden" name="kind" value="hire" />
                                  <input type="hidden" name="candidate_id" value={row.id} />
                                  <input type="hidden" name="position_id" value={vacancy.position_id} />
                                  <input type="hidden" name="branch_id" value={vacancy.branch_id} />
                                  <div className="grid gap-3 md:grid-cols-3">
                                    <Select id={`pp_c_${row.id}`} name="category" label={t("fields.category")} defaultValue="full_time">
                                      {CATEGORIES.map((value) => <option key={value} value={value}>{t(`categories.${value}`)}</option>)}
                                    </Select>
                                    <Input id={`pp_d_${row.id}`} name="starts_on" type="date" label={t("fields.startDate")} min={today} required />
                                    <Select id={`pp_s_${row.id}`} name="supervisor_employee_id" label={t("fields.supervisor")} defaultValue="">
                                      <option value="">—</option>
                                      {data.staff.filter((item) => item.status !== "left").map((item) => <option key={item.id} value={item.id}>{item.first_name} {item.last_name}</option>)}
                                    </Select>
                                  </div>
                                  <Textarea id={`pp_j_${row.id}`} name="justification" label={t("recruitment.justification")} minLength={10} maxLength={2000} rows={2} required />
                                </ActionForm>
                              </details>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {manageBranches.some((branch) => branch.id === vacancy.branch_id) && vacancy.status === "open" && (
                <details>
                  <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("recruitment.addCandidate")}</summary>
                  <ActionForm action={addCandidate.bind(null, vacancy.id)} labels={formLabels} submitLabel={t("recruitment.addCandidateSubmit")} variant="secondary" connected resetOnSuccess>
                    <div className="grid gap-3 md:grid-cols-3">
                      <Input id="ca_name" name="full_name" label={t("fields.fullName")} minLength={2} maxLength={160} required />
                      <Input id="ca_phone" name="phone" type="tel" label={t("fields.phone")} maxLength={40} />
                      <Input id="ca_email" name="email" type="email" label={t("fields.email")} maxLength={200} />
                      <Input id="ca_src" name="source" label={t("recruitment.source")} maxLength={120} />
                      <Input id="ca_date" name="applied_on" type="date" label={t("recruitment.appliedOn")} defaultValue={today} max={today} required />
                    </div>
                    <Textarea id="ca_notes" name="notes" label={t("recruitment.notes")} maxLength={3000} rows={2} />
                    <p className="text-caption text-neutral-600">{t("recruitment.privacy")}</p>
                  </ActionForm>
                </details>
              )}
            </>
          )}
        </Panel>
      </div>
      <p className="text-caption text-neutral-600">{t("recruitment.kindsNote", { kinds: APPOINTMENT_KINDS.map((kind) => t(`appointmentKinds.${kind}`)).join(", ") })}</p>
    </>
  );
}

export async function SettingsView({ data, formLabels, locale }: ViewContext) {
  const t = await getTranslations("hr");
  return (
    <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
      <Panel title={t("settings.title")} description={t("settings.body")}>
        {!data.settings && (
          <ActionForm action={setUpHr} labels={formLabels} submitLabel={t("settings.setUp")} connected quiet>
            <p className="text-body-sm text-neutral-700">{t("settings.setUpBody")}</p>
          </ActionForm>
        )}
        <ActionForm action={saveHrSettings} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
          <Input id="st_alert" name="contract_alert_days" type="number" min={7} max={365} label={t("settings.alertDays")} defaultValue={String(data.settings?.contract_alert_days ?? 60)} required />
          <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="work_saturday" defaultChecked={data.settings?.work_saturday ?? false} className="size-4" /> {t("settings.saturday")}</label>
        </ActionForm>
      </Panel>
      <Panel title={t("settings.holidays")} description={t("settings.holidaysBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.holidays.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2 py-2">
              <span>{formatDayAndMonth(row.on_date, locale)} · {row.name}</span>
              <ActionForm action={removeHoliday.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
            </li>
          ))}
          {data.holidays.length === 0 && <li className="py-2 text-neutral-600">{t("settings.noHolidays")}</li>}
        </ul>
        <ActionForm action={addHoliday} labels={formLabels} submitLabel={t("settings.addHoliday")} variant="secondary" connected resetOnSuccess>
          <div className="grid gap-3 md:grid-cols-2">
            <Input id="ho_date" name="on_date" type="date" label={t("fields.date")} required />
            <Input id="ho_name" name="name" label={t("fields.name")} minLength={2} maxLength={120} required />
          </div>
        </ActionForm>
      </Panel>
    </div>
  );
}

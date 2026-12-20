import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import {
  addComponent,
  addCycle,
  addRequirement,
  decideLeave,
  prepareRun,
  recordAttendance,
  requestLeave,
  runAction,
  saveBalance,
  saveLeaveType,
  setComponentActive,
  setCycle,
  setPayroll,
} from "./actions";
import { ATTENDANCE_STATUSES, CALCULATIONS, CATEGORIES, COMPONENT_KINDS, REQUIREMENT_SCOPES, type PayslipLine } from "./model";
import type { ViewContext } from "./views-people";

const LEAVE_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { requested: "warning", supervisor_approved: "info", approved: "success", rejected: "danger", cancelled: "neutral" };
const RUN_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { draft: "neutral", submitted: "warning", approved: "info", sent: "success", cancelled: "neutral" };

export async function LeaveView({ access, data, locale, formLabels, year }: ViewContext) {
  const t = await getTranslations("hr");
  const manage = access.branchesFor("hr.manage").length > 0;
  const typeName = new Map(data.leaveTypes.map((row) => [row.id, row.name]));
  const current = data.staff.filter((row) => row.status !== "left");
  const waiting = data.requests.filter((row) => row.status === "requested" || row.status === "supervisor_approved");
  const day = (value: string) => formatDayAndMonth(value, locale);
  return (
    <>
      <Panel title={t("leave.waiting", { count: waiting.length })} description={t("leave.waitingBody")}>
        {waiting.length === 0 ? <p className="text-body-sm text-neutral-600">{t("leave.noneWaiting")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {waiting.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <Link href={`/app/hr/${row.employee_id}`} className="font-medium text-neutral-900 hover:text-primary-700">{data.staffName.get(row.employee_id) ?? "—"}</Link>
                    <span className="block text-caption text-neutral-600">{typeName.get(row.leave_type_id)} · {day(row.starts_on)} → {day(row.ends_on)} · {t("leave.days", { count: Number(row.days) })}</span>
                  </span>
                  <Badge tone={LEAVE_TONE[row.status]}>{t(`leaveStatus.${row.status}`)}</Badge>
                </div>
                {row.reason && <p className="text-neutral-700">{row.reason}</p>}
                {row.supervisor_name && <p className="text-caption text-neutral-600">{t("leave.supervisorSaid", { name: row.supervisor_name })}</p>}
                {manage && (
                  <ActionForm action={decideLeave.bind(null, row.id)} labels={formLabels} submitLabel={t("leave.record")} variant="secondary" connected>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Select id={`ld_${row.id}`} name="decision" label={t("leave.decision")} defaultValue="approve">
                        <option value="approve">{t("leave.approve")}</option>
                        <option value="reject">{t("leave.reject")}</option>
                      </Select>
                      <Input id={`ln_${row.id}`} name="note" label={t("leave.note")} maxLength={500} />
                    </div>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("leave.history", { year })}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.requests.filter((row) => !waiting.includes(row)).slice(0, 60).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-neutral-900">{data.staffName.get(row.employee_id) ?? "—"}</span>
                  <span className="block text-caption text-neutral-600">{typeName.get(row.leave_type_id)} · {day(row.starts_on)} → {day(row.ends_on)} · {t("leave.days", { count: Number(row.days) })}{row.hr_name ? ` · ${row.hr_name}` : ""}</span>
                </span>
                <Badge tone={LEAVE_TONE[row.status]}>{t(`leaveStatus.${row.status}`)}</Badge>
              </li>
            ))}
            {data.requests.length === waiting.length && <li className="py-2 text-neutral-600">{t("leave.noHistory")}</li>}
          </ul>
        </Panel>
        {manage && current.length > 0 && data.leaveTypes.length > 0 && (
          <Panel title={t("leave.forSomeone")} description={t("leave.forSomeoneBody")}>
            <ActionForm action={requestLeave} labels={formLabels} submitLabel={t("leave.submit")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-2">
                <Select id="lr_emp" name="employee_id" label={t("fields.employee")} defaultValue={current[0]?.id} required>
                  {current.map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name}</option>)}
                </Select>
                <Select id="lr_type" name="leave_type_id" label={t("leave.type")} defaultValue={data.leaveTypes.find((row) => row.active)?.id} required>
                  {data.leaveTypes.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </Select>
                <Input id="lr_from" name="starts_on" type="date" label={t("leave.from")} required />
                <Input id="lr_to" name="ends_on" type="date" label={t("leave.to")} required />
              </div>
              <Input id="lr_reason" name="reason" label={t("leave.reason")} maxLength={500} />
              <p className="text-caption text-neutral-600">{t("leave.sickNote")}</p>
            </ActionForm>
          </Panel>
        )}
      </div>

      {manage && (
        <Panel title={t("leave.balances", { year })} description={t("leave.balancesBody")}>
          {data.leaveTypes.length === 0 ? <Notice tone="info">{t("leave.noTypes")}</Notice> : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-body-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                      <th className="py-2 pr-3 font-medium">{t("staff.name")}</th>
                      {data.leaveTypes.filter((row) => row.active).map((row) => <th key={row.id} className="px-3 py-2 font-medium">{row.name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {current.map((person) => (
                      <tr key={person.id} className="border-b border-neutral-200 last:border-0">
                        <td className="py-2 pr-3">{person.first_name} {person.last_name}</td>
                        {data.leaveTypes.filter((row) => row.active).map((type) => {
                          const balance = data.balances.find((row) => row.employee_id === person.id && row.leave_type_id === type.id);
                          const taken = data.requests.filter((row) => row.employee_id === person.id && row.leave_type_id === type.id && row.status === "approved" && row.starts_on.startsWith(String(year))).reduce((sum, row) => sum + Number(row.days), 0);
                          return <td key={type.id} className="px-3 py-2">{balance ? `${formatNumber(Number(balance.entitled_days) + Number(balance.carried_days) + Number(balance.adjustment_days) - taken, locale)} / ${formatNumber(Number(balance.entitled_days) + Number(balance.carried_days) + Number(balance.adjustment_days), locale)}` : "—"}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("leave.setBalance")}</summary>
                <ActionForm action={saveBalance} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                  <input type="hidden" name="year" value={year} />
                  <div className="grid gap-3 md:grid-cols-3">
                    <Select id="lb_emp" name="employee_id" label={t("fields.employee")} defaultValue={current[0]?.id} required>
                      {current.map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name}</option>)}
                    </Select>
                    <Select id="lb_type" name="leave_type_id" label={t("leave.type")} defaultValue={data.leaveTypes[0]?.id} required>
                      {data.leaveTypes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                    </Select>
                    <Input id="lb_ent" name="entitled_days" type="number" step="0.5" min={0} max={366} label={t("leave.entitled")} required />
                    <Input id="lb_car" name="carried_days" type="number" step="0.5" min={0} max={366} label={t("leave.carried")} defaultValue="0" />
                    <Input id="lb_adj" name="adjustment_days" type="number" step="0.5" min={-366} max={366} label={t("leave.adjustment")} defaultValue="0" />
                    <Input id="lb_note" name="note" label={t("leave.note")} maxLength={500} />
                  </div>
                </ActionForm>
              </details>
            </>
          )}
        </Panel>
      )}

      {manage && data.leaveTypes.length > 0 && (
        <Panel title={t("leave.types")} description={t("leave.typesBody")}>
          <div className="grid gap-4 md:grid-cols-2">
            {data.leaveTypes.map((row) => (
              <ActionForm key={row.id} action={saveLeaveType.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected quiet>
                <div className="rounded-md border border-neutral-200 p-3">
                  <p className="text-caption text-neutral-600">{row.code}</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input id={`lt_n_${row.id}`} name="name" label={t("fields.name")} defaultValue={row.name} maxLength={80} required />
                    <Input id={`lt_d_${row.id}`} name="annual_days" type="number" step="0.5" min={0} max={366} label={t("leave.annualDays")} defaultValue={row.annual_days === null ? "" : String(row.annual_days)} />
                    <Input id={`lt_c_${row.id}`} name="max_carry_over" type="number" step="0.5" min={0} max={366} label={t("leave.carryMax")} defaultValue={row.max_carry_over === null ? "" : String(row.max_carry_over)} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-body-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" name="paid" defaultChecked={row.paid} className="size-4" /> {t("leave.paid")}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" name="requires_document" defaultChecked={row.requires_document} className="size-4" /> {t("leave.needsDocument")}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={row.active} className="size-4" /> {t("leave.active")}</label>
                  </div>
                </div>
              </ActionForm>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}

export async function AttendanceView({ access, data, locale, formLabels, today, query }: ViewContext) {
  const t = await getTranslations("hr");
  const manage = access.branchesFor("hr.manage").length > 0;
  const date = typeof query.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.d) ? query.d : today;
  const current = data.staff.filter((row) => row.status !== "left" && row.start_date <= date);
  const byEmployee = new Map(data.attendance.map((row) => [row.employee_id, row]));
  const counts = ATTENDANCE_STATUSES.map((status) => [status, data.attendance.filter((row) => row.status === status).length] as const);
  const holiday = data.holidays.find((row) => row.on_date === date);
  return (
    <>
      <Panel title={t("attendance.title", { date: formatDayAndMonth(date, locale) })} description={t("attendance.body")}>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="attendance" />
          <Input id="ad" name="d" type="date" label={t("fields.date")} defaultValue={date} max={today} />
          <button type="submit" className={buttonClasses("secondary")}>{t("attendance.show")}</button>
        </form>
        {holiday && <Notice tone="info">{t("attendance.holiday", { name: holiday.name })}</Notice>}
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          <Kpi label={t("attendance.recorded")} value={`${data.attendance.length}/${current.length}`} />
          {counts.filter(([, count]) => count > 0).slice(0, 3).map(([status, count]) => <Kpi key={status} label={t(`attendanceStatus.${status}`)} value={String(count)} />)}
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-body-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                <th className="py-2 pr-3 font-medium">{t("staff.name")}</th>
                <th className="px-3 py-2 font-medium">{t("staff.status")}</th>
                <th className="px-3 py-2 font-medium">{t("attendance.in")}</th>
                <th className="px-3 py-2 font-medium">{t("attendance.out")}</th>
                <th className="py-2 pl-3 font-medium">{t("attendance.by")}</th>
              </tr>
            </thead>
            <tbody>
              {current.map((person) => {
                const row = byEmployee.get(person.id);
                return (
                  <tr key={person.id} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2 pr-3">{person.first_name} {person.last_name}</td>
                    <td className="px-3 py-2">{row ? <Badge tone={row.status === "absent" ? "danger" : row.status === "late" ? "warning" : "success"}>{t(`attendanceStatus.${row.status}`)}</Badge> : <span className="text-neutral-500">—</span>}</td>
                    <td className="px-3 py-2">{row?.check_in?.slice(0, 5) ?? "—"}</td>
                    <td className="px-3 py-2">{row?.check_out?.slice(0, 5) ?? "—"}</td>
                    <td className="py-2 pl-3 text-caption text-neutral-600">{row?.recorded_by_name ?? ""}{row?.note ? ` · ${row.note}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {manage && current.length > 0 && (
        <Panel title={t("attendance.record")} description={t("attendance.recordBody")}>
          <ActionForm action={recordAttendance} labels={formLabels} submitLabel={t("save")} variant="secondary" connected resetOnSuccess>
            <input type="hidden" name="work_date" value={date} />
            <div className="grid gap-3 md:grid-cols-5">
              <Select id="at_emp" name="employee_id" label={t("fields.employee")} defaultValue={current[0]?.id} required>
                {current.map((row) => <option key={row.id} value={row.id}>{row.first_name} {row.last_name}</option>)}
              </Select>
              <Select id="at_status" name="status" label={t("staff.status")} defaultValue="present">
                {ATTENDANCE_STATUSES.map((value) => <option key={value} value={value}>{t(`attendanceStatus.${value}`)}</option>)}
              </Select>
              <Input id="at_in" name="check_in" type="time" label={t("attendance.in")} />
              <Input id="at_out" name="check_out" type="time" label={t("attendance.out")} />
              <Input id="at_note" name="note" label={t("leave.note")} maxLength={300} />
            </div>
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

export async function PerformanceView({ access, data, locale, formLabels, query }: ViewContext) {
  const t = await getTranslations("hr");
  const manage = access.branchesFor("hr.manage").length > 0;
  const cycleId = typeof query.c === "string" ? query.c : (data.cycles.find((row) => row.status === "open")?.id ?? null);
  const cycle = data.cycles.find((row) => row.id === cycleId) ?? null;
  return (
    <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
      <Panel title={t("performance.cycles")} description={t("performance.cyclesBody")}>
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.cycles.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <Link href={`/app/hr?tab=performance&c=${row.id}`} aria-current={row.id === cycleId ? "page" : undefined} className="font-medium text-neutral-900 hover:text-primary-700">{row.name}</Link>
                <span className="block text-caption text-neutral-600">{formatDayAndMonth(row.starts_on, locale)} → {formatDayAndMonth(row.ends_on, locale)}</span>
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={row.status === "open" ? "success" : row.status === "planned" ? "neutral" : "info"}>{t(`cycleStatus.${row.status}`)}</Badge>
                {manage && row.status === "planned" && <ActionForm action={setCycle.bind(null, row.id, "open")} labels={formLabels} submitLabel={t("performance.open")} variant="ghost" connected quiet confirm={t("performance.openConfirm")} />}
                {manage && row.status === "open" && <ActionForm action={setCycle.bind(null, row.id, "close")} labels={formLabels} submitLabel={t("performance.close")} variant="ghost" connected quiet confirm={t("performance.closeConfirm")} />}
              </span>
            </li>
          ))}
          {data.cycles.length === 0 && <li className="py-2 text-neutral-600">{t("performance.noCycles")}</li>}
        </ul>
        {manage && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("performance.newCycle")}</summary>
            <ActionForm action={addCycle} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
              <Input id="cy_name" name="name" label={t("fields.name")} minLength={3} maxLength={120} required />
              <div className="grid gap-3 md:grid-cols-2">
                <Input id="cy_from" name="starts_on" type="date" label={t("leave.from")} required />
                <Input id="cy_to" name="ends_on" type="date" label={t("leave.to")} required />
              </div>
            </ActionForm>
          </details>
        )}
      </Panel>
      <Panel title={cycle ? cycle.name : t("performance.reviews")} description={t("performance.reviewsBody")} className="xl:col-span-2">
        {!cycle ? <p className="text-body-sm text-neutral-600">{t("performance.pickCycle")}</p> : data.reviews.length === 0 ? <p className="text-body-sm text-neutral-600">{t("performance.noReviews")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-body-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("staff.name")}</th>
                  <th className="px-3 py-2 font-medium">{t("performance.reviewer")}</th>
                  <th className="px-3 py-2 font-medium">{t("staff.status")}</th>
                  <th className="py-2 pl-3 font-medium">{t("performance.rating")}</th>
                </tr>
              </thead>
              <tbody>
                {data.reviews.map((row) => (
                  <tr key={row.id} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2 pr-3"><Link href={`/app/hr/${row.employee_id}`} className="font-medium text-neutral-900 hover:text-primary-700">{data.staffName.get(row.employee_id) ?? "—"}</Link>{row.promotion_recommended && <span className="ml-1"><Badge tone="info">{t("performance.promotion")}</Badge></span>}</td>
                    <td className="px-3 py-2">{row.reviewer_employee_id ? data.staffName.get(row.reviewer_employee_id) : t("performance.hrReviews")}</td>
                    <td className="px-3 py-2"><Badge tone={row.status === "acknowledged" || row.status === "reviewed" ? "success" : "warning"}>{t(`reviewStatus.${row.status}`)}</Badge></td>
                    <td className="py-2 pl-3">{row.rating ? `${row.rating}/5` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export async function TrainingView({ access, data, formLabels, today }: ViewContext) {
  const t = await getTranslations("hr");
  const manage = access.branchesFor("hr.manage").length > 0;
  const leadershipPosts = new Set(data.positions.filter((row) => row.is_leadership).map((row) => row.id));
  const current = data.staff.filter((row) => row.status !== "left");
  const programme = new Map(data.programmes.map((row) => [row.id, row.title]));
  const course = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const coverage = data.requirements.filter((row) => row.active).map((requirement) => {
    const applies = current.filter((person) =>
      requirement.applies_to === "all" ? true
        : requirement.applies_to === "leadership" ? Boolean(person.position_id && leadershipPosts.has(person.position_id))
          : requirement.applies_to === "category" ? person.category === requirement.category
            : person.position_id === requirement.position_id,
    );
    const done = new Set(data.training.filter((row) => row.requirement_id === requirement.id && row.status === "completed" && (!row.expires_on || row.expires_on >= today)).map((row) => row.employee_id));
    return { requirement, applies, missing: applies.filter((person) => !done.has(person.id)) };
  });
  return (
    <>
      <Panel title={t("training.coverage")} description={t("training.coverageBody")}>
        {coverage.length === 0 ? <p className="text-body-sm text-neutral-600">{t("training.noRequirements")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {coverage.map(({ requirement, applies, missing }) => (
              <li key={requirement.id} className="flex flex-col gap-1 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-neutral-900">{requirement.title}</span>
                    <span className="block text-caption text-neutral-600">{[t(`trainingKinds.${requirement.kind}`), t(`scopes.${requirement.applies_to}`), requirement.programme_id ? t("training.academy", { title: programme.get(requirement.programme_id) ?? "—" }) : null, requirement.course_id ? t("training.course", { title: course.get(requirement.course_id) ?? "—" }) : null, requirement.renew_months ? t("training.renew", { count: requirement.renew_months }) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Badge tone={missing.length === 0 ? "success" : "warning"}>{applies.length - missing.length}/{applies.length}</Badge>
                </div>
                {missing.length > 0 && <p className="text-caption text-neutral-700">{t("training.missing")} {missing.slice(0, 12).map((person) => `${person.first_name} ${person.last_name}`).join(", ")}{missing.length > 12 ? " …" : ""}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="text-caption text-neutral-600">{t("training.academyNote")}</p>
      </Panel>
      {manage && (
        <Panel title={t("training.addRequirement")}>
          <ActionForm action={addRequirement} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
            <div className="grid gap-3 md:grid-cols-3">
              <Input id="tr_title" name="title" label={t("fields.title")} minLength={3} maxLength={160} required />
              <Select id="tr_kind" name="kind" label={t("training.kind")} defaultValue="mandatory">
                {(["mandatory", "leadership", "professional", "certification"] as const).map((value) => <option key={value} value={value}>{t(`trainingKinds.${value}`)}</option>)}
              </Select>
              <Select id="tr_scope" name="applies_to" label={t("training.appliesTo")} defaultValue="all">
                {REQUIREMENT_SCOPES.map((value) => <option key={value} value={value}>{t(`scopes.${value}`)}</option>)}
              </Select>
              <Select id="tr_cat" name="category" label={t("training.ifCategory")} defaultValue="">
                <option value="">—</option>
                {CATEGORIES.map((value) => <option key={value} value={value}>{t(`categories.${value}`)}</option>)}
              </Select>
              <Select id="tr_pos" name="position_id" label={t("training.ifPosition")} defaultValue="">
                <option value="">—</option>
                {data.positions.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
              </Select>
              <Select id="tr_prog" name="programme_id" label={t("training.programme")} defaultValue="">
                <option value="">—</option>
                {data.programmes.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
              </Select>
              <Select id="tr_course" name="course_id" label={t("training.academyCourse")} defaultValue="">
                <option value="">—</option>
                {data.courses.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
              </Select>
              <Input id="tr_renew" name="renew_months" type="number" min={1} max={120} label={t("training.renewMonths")} />
            </div>
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

export async function PayrollView({ access, data, locale, formLabels, query }: ViewContext) {
  const t = await getTranslations("hr");
  const payroll = access.can("hr.payroll");
  const approve = access.can("hr.approve");
  const enabled = data.settings?.payroll_enabled ?? false;
  const runId = typeof query.r === "string" ? query.r : null;
  const run = data.runs.find((row) => row.id === runId) ?? null;
  const money = (value: number | string, currency: string) => `${formatNumber(Number(value), locale)}\u00a0${currency}`;
  const thisMonth = new Date().toISOString().slice(0, 7);
  return (
    <>
      <Notice tone={enabled ? "info" : "pending"} title={enabled ? t("payroll.onTitle") : t("payroll.offTitle")}>
        {enabled ? t("payroll.onBody", { who: data.settings?.payroll_checked_by ?? "—", date: data.settings?.payroll_checked_on ? formatDayAndMonth(data.settings.payroll_checked_on, locale) : "—" }) : t("payroll.offBody")}
      </Notice>
      {payroll && (
        <Panel title={t("payroll.switch")} description={t("payroll.switchBody")}>
          <ActionForm action={setPayroll} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="enabled" defaultChecked={enabled} className="size-4" /> {t("payroll.enable")}</label>
            <div className="grid gap-3 md:grid-cols-2">
              <Input id="py_by" name="checked_by" label={t("payroll.checkedBy")} defaultValue={data.settings?.payroll_checked_by ?? ""} maxLength={160} />
              <Input id="py_on" name="checked_on" type="date" label={t("payroll.checkedOn")} defaultValue={data.settings?.payroll_checked_on ?? ""} />
            </div>
            <Textarea id="py_note" name="note" label={t("payroll.checkNote")} defaultValue={data.settings?.payroll_check_note ?? ""} maxLength={2000} rows={2} />
          </ActionForm>
        </Panel>
      )}
      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("payroll.runs")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.runs.map((row) => {
              const totals = (row.totals ?? {}) as Record<string, { count: number; net: number }>;
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link href={`/app/hr?tab=payroll&r=${row.id}`} aria-current={row.id === runId ? "page" : undefined} className="font-medium text-neutral-900 hover:text-primary-700">{row.period}</Link>
                    <span className="block text-caption text-neutral-600">{Object.entries(totals).map(([currency, value]) => `${t("payroll.net")} ${money(value.net, currency)}`).join(" · ") || "—"}</span>
                  </span>
                  <Badge tone={RUN_TONE[row.status]}>{t(`runStatus.${row.status}`)}</Badge>
                </li>
              );
            })}
            {data.runs.length === 0 && <li className="py-2 text-neutral-600">{t("payroll.noRuns")}</li>}
          </ul>
          {payroll && enabled && (
            <ActionForm action={prepareRun} labels={formLabels} submitLabel={t("payroll.prepare")} variant="secondary" connected>
              <Input id="pr_period" name="period" type="month" label={t("payroll.period")} defaultValue={thisMonth} required />
            </ActionForm>
          )}
        </Panel>
        <Panel title={run ? t("payroll.runTitle", { period: run.period }) : t("payroll.payslips")} className="xl:col-span-2">
          {!run ? <p className="text-body-sm text-neutral-600">{t("payroll.pickRun")}</p> : (
            <>
              <p className="text-caption text-neutral-600">{[t("payroll.preparedBy", { name: run.prepared_by_name ?? "—" }), run.approved_by_name ? t("payroll.approvedBy", { name: run.approved_by_name }) : null, run.note].filter(Boolean).join(" · ")}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-body-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                      <th className="py-2 pr-3 font-medium">{t("staff.name")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("payroll.base")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("payroll.allowances")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("payroll.deductions")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("payroll.net")}</th>
                      <th className="py-2 pl-3 text-right font-medium">{t("payroll.employer")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payslips.map((row) => (
                      <tr key={row.id} className="border-b border-neutral-200 align-top last:border-0">
                        <td className="py-2 pr-3">
                          {data.staffName.get(row.employee_id) ?? "—"}
                          <details>
                            <summary className="cursor-pointer text-caption text-primary-700">{t("payroll.lines")}</summary>
                            <ul className="text-caption text-neutral-700">
                              {((row.lines ?? []) as unknown as PayslipLine[]).map((line) => <li key={line.code}>{line.name}: {money(line.amount, row.currency)}</li>)}
                            </ul>
                          </details>
                        </td>
                        <td className="px-3 py-2 text-right">{money(row.base_amount, row.currency)}</td>
                        <td className="px-3 py-2 text-right">{money(row.allowances, row.currency)}</td>
                        <td className="px-3 py-2 text-right">{money(row.deductions, row.currency)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{money(row.net, row.currency)}</td>
                        <td className="py-2 pl-3 text-right">{money(row.employer_cost, row.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {payroll && run.status === "draft" && <ActionForm action={runAction.bind(null, run.id, "submit")} labels={formLabels} submitLabel={t("payroll.submit")} connected quiet />}
                {approve && run.status === "submitted" && run.prepared_by !== access.userId && (
                  <>
                    <ActionForm action={runAction.bind(null, run.id, "approve")} labels={formLabels} submitLabel={t("payroll.approve")} connected quiet confirm={t("payroll.approveConfirm")} />
                    <ActionForm action={runAction.bind(null, run.id, "return")} labels={formLabels} submitLabel={t("payroll.return")} variant="secondary" connected>
                      <Input id="rn_note" name="note" label={t("leave.note")} maxLength={1000} required />
                    </ActionForm>
                  </>
                )}
                {approve && run.status === "submitted" && run.prepared_by === access.userId && <p className="text-caption text-neutral-600">{t("payroll.notYours")}</p>}
                {payroll && run.status === "approved" && <ActionForm action={runAction.bind(null, run.id, "send")} labels={formLabels} submitLabel={t("payroll.send")} connected quiet confirm={t("payroll.sendConfirm")} />}
                {payroll && (run.status === "draft" || run.status === "submitted") && <ActionForm action={runAction.bind(null, run.id, "cancel")} labels={formLabels} submitLabel={t("payroll.cancel")} variant="ghost" connected quiet confirm={t("payroll.cancelConfirm")} />}
              </div>
              {run.status === "sent" && <Notice tone="success">{t("payroll.sentBody")}</Notice>}
            </>
          )}
        </Panel>
      </div>
      {payroll && (
        <Panel title={t("payroll.components")} description={t("payroll.componentsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.components.map((row) => (
              <li key={row.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${row.active ? "" : "opacity-60"}`}>
                <span>
                  <span className="font-medium text-neutral-900">{row.name}</span> <span className="text-caption text-neutral-600">{row.code}</span>
                  <span className="block text-caption text-neutral-600">{[t(`componentKinds.${row.kind}`), t(`calculations.${row.calculation}`, { value: formatNumber(Number(row.default_value), locale) }), row.applies_to_all ? t("payroll.everyone") : t("payroll.chosen"), row.note].filter(Boolean).join(" · ")}</span>
                </span>
                <ActionForm action={setComponentActive.bind(null, row.id, !row.active)} labels={formLabels} submitLabel={row.active ? t("structure.archive") : t("structure.restore")} variant="ghost" connected quiet />
              </li>
            ))}
            {data.components.length === 0 && <li className="py-2 text-neutral-600">{t("payroll.noComponents")}</li>}
          </ul>
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("payroll.addComponent")}</summary>
            <ActionForm action={addComponent} labels={formLabels} submitLabel={t("structure.add")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-3">
                <Input id="pc_code" name="code" label={t("payroll.code")} pattern="[a-z][a-z0-9_]{1,29}" maxLength={30} required />
                <Input id="pc_name" name="name" label={t("fields.name")} maxLength={80} required />
                <Select id="pc_kind" name="kind" label={t("payroll.kind")} defaultValue="allowance">
                  {COMPONENT_KINDS.map((value) => <option key={value} value={value}>{t(`componentKinds.${value}`)}</option>)}
                </Select>
                <Select id="pc_calc" name="calculation" label={t("payroll.calculation")} defaultValue="fixed">
                  {CALCULATIONS.map((value) => <option key={value} value={value}>{t(`calculations.${value}`, { value: "…" })}</option>)}
                </Select>
                <Input id="pc_value" name="default_value" type="number" step="0.01" min={0} label={t("payroll.value")} required />
              </div>
              <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="applies_to_all" className="size-4" /> {t("payroll.appliesAll")}</label>
              <Input id="pc_note" name="note" label={t("payroll.source")} maxLength={500} />
              <p className="text-caption text-neutral-600">{t("payroll.noRates")}</p>
            </ActionForm>
          </details>
        </Panel>
      )}
    </>
  );
}

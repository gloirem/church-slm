import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatNumber } from "@/lib/format";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { acknowledgeReview, cancelLeave, checkIn, checkOut, decideLeave, requestLeave, setObjectiveStatus, writeManagerReview, writeSelfAssessment } from "@/modules/hr/actions";
import { OBJECTIVE_STATUSES, workingDays, type PayslipLine } from "@/modules/hr/model";
import { OpenFile } from "@/modules/hr/open-file";
import { loadMyHr } from "@/modules/hr/queries";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";
import { loadPortal } from "@/modules/portal/queries";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("hr.me");
  return { title: t("title") };
}

const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { requested: "warning", supervisor_approved: "info", approved: "success", rejected: "danger", cancelled: "neutral" };

/** "My HR": a staff member's own file, and the approvals they owe the people who report to them. */
export default async function MyHrPage() {
  const [church, locale, t, h, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("hr.me"), getTranslations("hr"), getFormLabels()]);
  const portal = await loadPortal(church.slug);
  if (portal.state === "preview" || portal.state === "signedOut") return null;
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  if (!isModuleEnabled(church, "hr")) {
    return (<><PageHeader title={t("title")} actions={back} /><EmptyState title={t("notOffered")} /></>);
  }
  const access = await getMembersAccess(church.slug);
  await connection();
  const mine = await loadMyHr(access);
  if (!mine?.me) {
    return (<><PageHeader title={t("title")} actions={back} /><EmptyState title={t("noFile")} description={t("noFileBody")} /></>);
  }
  const { me } = mine;
  const today = todayIn(church.timeZone);
  const day = (value: string) => formatDayAndMonth(value, locale);
  const money = (value: number | string, currency: string) => `${formatNumber(Number(value), locale)}\u00a0${currency}`;
  const typeName = new Map(mine.leaveTypes.map((row) => [row.id, row.name]));
  const todayRow = mine.attendance.find((row) => row.employee_id === me.id && row.work_date === today);
  const waitingForMe = mine.teamRequests.filter((row) => row.status === "requested");
  const teamToday = mine.team.map((person) => ({ person, row: mine.attendance.find((item) => item.employee_id === person.id && item.work_date === today) }));
  const preview = workingDays(today, today, mine.holidays);

  return (
    <>
      <PageHeader title={t("title")} description={[me.employee_number, me.position_id ? mine.positionTitle.get(me.position_id) : null].filter(Boolean).join(" · ")} actions={back} />

      <Panel title={t("today", { date: formatLongDate(today, locale, "UTC") })}>
        {todayRow ? (
          <p className="text-body-sm text-neutral-800">{t("checkedIn", { time: todayRow.check_in?.slice(0, 5) ?? "—" })}{todayRow.check_out ? ` · ${t("checkedOut", { time: todayRow.check_out.slice(0, 5) })}` : ""} · {h(`attendanceStatus.${todayRow.status}`)}</p>
        ) : preview === 0 ? <p className="text-body-sm text-neutral-600">{t("dayOff")}</p> : <p className="text-body-sm text-neutral-600">{t("notCheckedIn")}</p>}
        <div className="flex flex-wrap gap-2">
          {!todayRow && preview > 0 && (
            <>
              <ActionForm action={checkIn.bind(null, false)} labels={formLabels} submitLabel={t("checkIn")} connected quiet />
              <ActionForm action={checkIn.bind(null, true)} labels={formLabels} submitLabel={t("checkInRemote")} variant="secondary" connected quiet />
            </>
          )}
          {todayRow && !todayRow.check_out && todayRow.check_in && <ActionForm action={checkOut} labels={formLabels} submitLabel={t("checkOut")} variant="secondary" connected quiet />}
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("leave", { year: mine.year })}>
          <ul className="flex flex-col gap-1 text-body-sm">
            {mine.leaveTypes.map((row) => {
              const left = mine.available.get(row.id);
              return <li key={row.id} className="flex justify-between gap-2"><span>{row.name}</span><span className="font-semibold">{left === null || left === undefined ? "—" : h("leave.days", { count: Number(left) })}</span></li>;
            })}
          </ul>
          {mine.leaveTypes.length > 0 && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("askLeave")}</summary>
              <ActionForm action={requestLeave} labels={formLabels} submitLabel={h("leave.submit")} variant="secondary" connected resetOnSuccess>
                <input type="hidden" name="employee_id" value={me.id} />
                <div className="grid gap-3 md:grid-cols-3">
                  <Select id="ml_type" name="leave_type_id" label={h("leave.type")} defaultValue={mine.leaveTypes[0]?.id}>
                    {mine.leaveTypes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  <Input id="ml_from" name="starts_on" type="date" label={h("leave.from")} min={today} required />
                  <Input id="ml_to" name="ends_on" type="date" label={h("leave.to")} min={today} required />
                </div>
                <Input id="ml_reason" name="reason" label={h("leave.reason")} maxLength={500} />
                <p className="text-caption text-neutral-600">{h("leave.sickNote")}</p>
              </ActionForm>
            </details>
          )}
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {mine.myRequests.slice(0, 12).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {typeName.get(row.leave_type_id)} · {day(row.starts_on)} → {day(row.ends_on)} · {h("leave.days", { count: Number(row.days) })}
                  {row.decision_note && <span className="block text-caption text-neutral-600">{row.decision_note}</span>}
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={TONE[row.status]}>{h(`leaveStatus.${row.status}`)}</Badge>
                  {(row.status === "requested" || row.status === "supervisor_approved" || (row.status === "approved" && row.starts_on > today)) && <ActionForm action={cancelLeave.bind(null, row.id)} labels={formLabels} submitLabel={t("cancel")} variant="ghost" connected quiet confirm={t("cancelConfirm")} />}
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        {mine.team.length > 0 && (
          <Panel title={t("team", { count: mine.team.length })} description={t("teamBody")}>
            {waitingForMe.length === 0 ? <p className="text-body-sm text-neutral-600">{t("noTeamLeave")}</p> : (
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {waitingForMe.map((row) => (
                  <li key={row.id} className="flex flex-col gap-2 py-2">
                    <span><span className="font-medium">{mine.staffName.get(row.employee_id)}</span> · {typeName.get(row.leave_type_id)} · {day(row.starts_on)} → {day(row.ends_on)} · {h("leave.days", { count: Number(row.days) })}</span>
                    <ActionForm action={decideLeave.bind(null, row.id)} labels={formLabels} submitLabel={h("leave.record")} variant="secondary" connected>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Select id={`tl_${row.id}`} name="decision" label={h("leave.decision")} defaultValue="approve">
                          <option value="approve">{h("leave.approve")}</option>
                          <option value="reject">{h("leave.reject")}</option>
                        </Select>
                        <Input id={`tn_${row.id}`} name="note" label={h("leave.note")} maxLength={500} />
                      </div>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
            <h3 className="text-body-sm font-semibold text-neutral-900">{t("teamToday")}</h3>
            <ul className="flex flex-col gap-1 text-body-sm">
              {teamToday.map(({ person, row }) => (
                <li key={person.id} className="flex justify-between gap-2"><span>{person.first_name} {person.last_name}</span><span className="text-neutral-700">{row ? `${h(`attendanceStatus.${row.status}`)}${row.check_in ? ` · ${row.check_in.slice(0, 5)}` : ""}` : "—"}</span></li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("objectives")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {mine.myObjectives.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{row.title}</span><span className="block text-caption text-neutral-600">{[row.measure, row.due_on ? h("file.due", { date: day(row.due_on) }) : null, row.set_by_name].filter(Boolean).join(" · ")}</span></span>
                <ActionForm action={setObjectiveStatus.bind(null, row.id)} labels={formLabels} submitLabel={h("save")} variant="ghost" connected quiet>
                  <Select id={`mo_${row.id}`} name="status" label={h("staff.status")} defaultValue={row.status}>
                    {OBJECTIVE_STATUSES.map((value) => <option key={value} value={value}>{h(`objectiveStatus.${value}`)}</option>)}
                  </Select>
                </ActionForm>
              </li>
            ))}
            {mine.myObjectives.length === 0 && <li className="py-2 text-neutral-600">{h("file.noObjectives")}</li>}
          </ul>
          {mine.myReviews.map((row) => (
            <div key={row.id} className="flex flex-col gap-2 rounded-md border border-neutral-200 p-3 text-body-sm">
              <p className="font-medium">{mine.cycleName.get(row.cycle_id) ?? "—"} · {h(`reviewStatus.${row.status}`)}{row.rating ? ` · ${row.rating}/5` : ""}</p>
              {row.self_assessment && <p className="whitespace-pre-line text-neutral-700"><span className="font-medium">{h("file.selfAssessment")}</span> {row.self_assessment}</p>}
              {row.manager_assessment && <p className="whitespace-pre-line text-neutral-700"><span className="font-medium">{h("file.managerAssessment")}</span> {row.manager_assessment}</p>}
              {row.development_plan && <p className="whitespace-pre-line text-neutral-700"><span className="font-medium">{h("file.plan")}</span> {row.development_plan}</p>}
              {row.status === "open" && mine.cycleOpen.has(row.cycle_id) && (
                <ActionForm action={writeSelfAssessment.bind(null, row.id)} labels={formLabels} submitLabel={t("sendSelf")} variant="secondary" connected>
                  <Textarea id={`sa_${row.id}`} name="text" label={h("file.selfAssessment")} minLength={10} maxLength={4000} rows={4} required />
                </ActionForm>
              )}
              {row.status === "reviewed" && (
                <ActionForm action={acknowledgeReview.bind(null, row.id)} labels={formLabels} submitLabel={t("acknowledge")} variant="secondary" connected>
                  <Textarea id={`ak_${row.id}`} name="comment" label={h("file.employeeComment")} maxLength={2000} rows={2} />
                </ActionForm>
              )}
            </div>
          ))}
        </Panel>

        {mine.teamReviews.some((row) => row.status === "open" || row.status === "self_done") && (
          <Panel title={t("teamReviews")} description={t("teamReviewsBody")}>
            {mine.teamReviews.filter((row) => row.status === "open" || row.status === "self_done").map((row) => (
              <details key={row.id}>
                <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{mine.staffName.get(row.employee_id)} · {mine.cycleName.get(row.cycle_id)} · {h(`reviewStatus.${row.status}`)}</summary>
                {row.self_assessment && <p className="mt-2 whitespace-pre-line text-body-sm text-neutral-700"><span className="font-medium">{h("file.selfAssessment")}</span> {row.self_assessment}</p>}
                <ul className="mt-2 text-caption text-neutral-700">
                  {mine.teamObjectives.filter((item) => item.employee_id === row.employee_id).map((item) => <li key={item.id}>{item.title}: {h(`objectiveStatus.${item.status}`)}</li>)}
                </ul>
                <ActionForm action={writeManagerReview.bind(null, row.id)} labels={formLabels} submitLabel={h("file.giveReview")} variant="secondary" connected confirm={h("file.giveConfirm")}>
                  <Textarea id={`tm_a_${row.id}`} name="assessment" label={h("file.managerAssessment")} minLength={10} maxLength={4000} rows={3} required />
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input id={`tm_r_${row.id}`} name="rating" type="number" min={1} max={5} label={h("performance.rating")} required />
                    <label className="flex items-center gap-2 self-end text-body-sm"><input type="checkbox" name="promotion" className="size-4" /> {h("performance.promotion")}</label>
                  </div>
                  <Textarea id={`tm_s_${row.id}`} name="strengths" label={h("file.strengths")} maxLength={2000} rows={2} />
                  <Textarea id={`tm_i_${row.id}`} name="improvements" label={h("file.improvements")} maxLength={2000} rows={2} />
                  <Textarea id={`tm_p_${row.id}`} name="plan" label={h("file.plan")} maxLength={3000} rows={2} />
                </ActionForm>
              </details>
            ))}
          </Panel>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("payslips")} description={t("payslipsBody")}>
          {mine.payslips.length === 0 ? <p className="text-body-sm text-neutral-600">{t("noPayslips")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {mine.payslips.map((row) => (
                <li key={row.id} className="py-2">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap justify-between gap-2"><span className="font-medium">{row.period}</span><span>{h("payroll.net")} {money(row.net, row.currency)}</span></summary>
                    <ul className="mt-1 text-caption text-neutral-700">
                      <li>{h("payroll.base")}: {money(row.base_amount, row.currency)}</li>
                      {((row.lines ?? []) as unknown as PayslipLine[]).filter((line) => line.kind !== "employer").map((line) => <li key={line.code}>{line.name}: {line.kind === "deduction" ? "−" : "+"}{money(line.amount, row.currency)}</li>)}
                      <li className="font-semibold">{h("payroll.net")}: {money(row.net, row.currency)}</li>
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("file")}>
          <h3 className="text-body-sm font-semibold text-neutral-900">{h("file.contracts")}</h3>
          <ul className="text-body-sm text-neutral-800">
            {mine.contracts.map((row) => <li key={row.id}>{row.reference} · {h(`contractKinds.${row.kind}`)} · {day(row.starts_on)} → {row.ends_on ? day(row.ends_on) : h("file.openEnded")} · {h(`contractStatus.${row.status}`)}</li>)}
            {mine.contracts.length === 0 && <li className="text-neutral-600">—</li>}
          </ul>
          <h3 className="text-body-sm font-semibold text-neutral-900">{h("file.documents")}</h3>
          <ul className="flex flex-col gap-1 text-body-sm">
            {mine.documents.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-2"><span>{row.title} · {h(`documentCategories.${row.category}`)}</span><OpenFile documentId={row.id} label={h("file.open")} failedLabel={h("file.openFailed")} /></li>)}
            {mine.documents.length === 0 && <li className="text-neutral-600">{t("noDocuments")}</li>}
          </ul>
          <h3 className="text-body-sm font-semibold text-neutral-900">{h("file.training")}</h3>
          <ul className="text-body-sm text-neutral-800">
            {mine.training.map((row) => <li key={row.id}>{row.title} · {h(`trainingStatus.${row.status}`)}{row.expires_on ? ` · ${h("file.expires", { date: day(row.expires_on) })}` : ""}</li>)}
            {mine.training.length === 0 && <li className="text-neutral-600">—</li>}
          </ul>
          <h3 className="text-body-sm font-semibold text-neutral-900">{h("file.contacts")}</h3>
          <ul className="text-body-sm text-neutral-800">
            {mine.contacts.map((row) => <li key={row.id}>{row.name}{row.relationship ? ` (${row.relationship})` : ""} · {row.phone}</li>)}
            {mine.contacts.length === 0 && <li className="text-neutral-600">{t("noContacts")}</li>}
          </ul>
          <p className="text-caption text-neutral-600">{t("correctHr")}</p>
        </Panel>
      </div>
    </>
  );
}

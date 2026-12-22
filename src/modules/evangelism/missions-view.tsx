import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { addMissionReport, addParticipant, addPartner, decide, removeParticipant, requestMissionFunds, saveMission, setParticipantFlag, submitForApproval } from "./actions";
import type { loadMissions } from "./extension-queries";
import { MISSING_KEYS, MISSION_SCOPES, PARTICIPANT_ROLES, PARTNER_KINDS } from "./model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Data = NonNullable<Awaited<ReturnType<typeof loadMissions>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
type MissionRow = NonNullable<Data["selected"]>["mission"];
const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { draft: "neutral", submitted: "warning", approved: "success", returned: "danger", completed: "info", cancelled: "neutral" };

/** Missions: list, preparation with safeguards, team, approval, reports, money, partners. */
export async function MissionsView({ access, data, year, locale, today, formLabels, personQuery, yearNav }: { access: MembersAccess; data: Data; year: number; locale: Locale; today: string; formLabels: Labels; personQuery: string; yearNav: React.ReactNode }) {
  const t = await getTranslations("evangelism");
  const manageBranches = access.branchesFor("evangelism.manage");
  const canManage = manageBranches.length > 0;
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const partnerName = new Map(data.partners.map((row) => [row.id, row.name]));
  const day = (value: string) => formatDayAndMonth(value, locale);
  const usd = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const link = (id: string) => `/app/evangelism?tab=missions&m=${id}&year=${year}`;
  const ofYear = data.missions.filter((row) => row.starts_on.startsWith(String(year)) || row.ends_on.startsWith(String(year)));
  const s = data.selected;

  const missionFields = (m: MissionRow | null, team: { id: string; name: string }[]) => (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Input id="mi_title" name="title" label={t("fields.title")} defaultValue={m?.title ?? ""} minLength={3} maxLength={160} required className="md:col-span-2" />
        <Select id="mi_scope" name="scope" label={t("missions.scope")} defaultValue={m?.scope ?? "local"}>
          {MISSION_SCOPES.map((scope) => <option key={scope} value={scope}>{t(`scopes.${scope}`)}</option>)}
        </Select>
        <Select id="mi_branch" name="branch_id" label={t("fields.branch")} defaultValue={m?.branch_id ?? manageBranches[0]?.id ?? ""} required>
          {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </Select>
        <Input id="mi_dest" name="destination" label={t("missions.destination")} defaultValue={m?.destination ?? ""} minLength={2} maxLength={300} required />
        <Select id="mi_host" name="host_partner_id" label={t("missions.host")} defaultValue={m?.host_partner_id ?? ""}>
          <option value="">—</option>
          {data.partners.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
        <Input id="mi_start" name="starts_on" type="date" label={t("fields.start")} defaultValue={m?.starts_on ?? ""} required />
        <Input id="mi_end" name="ends_on" type="date" label={t("fields.end")} defaultValue={m?.ends_on ?? ""} required />
        <Input id="mi_budget" name="budget_usd" inputMode="decimal" label={t("fields.budget")} defaultValue={m?.budget_usd?.toString() ?? ""} />
        {team.length > 0 && (
          <Select id="mi_leader" name="leader_person_id" label={t("missions.leader")} defaultValue={m?.leader_person_id ?? ""}>
            <option value="">—</option>
            {team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </Select>
        )}
      </div>
      <Textarea id="mi_purpose" name="purpose" label={t("missions.purpose")} defaultValue={m?.purpose ?? ""} maxLength={3000} rows={2} />
      <div className="grid gap-3 md:grid-cols-2">
        <Textarea id="mi_act" name="activities_plan" label={t("missions.activities")} defaultValue={m?.activities_plan ?? ""} maxLength={3000} rows={2} />
        <Textarea id="mi_travel" name="travel" label={t("missions.travel")} defaultValue={m?.travel ?? ""} maxLength={2000} rows={2} />
        <Textarea id="mi_acc" name="accommodation" label={t("missions.accommodation")} defaultValue={m?.accommodation ?? ""} maxLength={2000} rows={2} />
        <Textarea id="mi_eq" name="equipment" label={t("missions.equipment")} defaultValue={m?.equipment ?? ""} maxLength={2000} rows={2} />
      </div>
      <Textarea id="mi_emerg" name="emergency_plan" label={t("missions.emergency")} defaultValue={m?.emergency_plan ?? ""} maxLength={2000} rows={2} />
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="minors_involved" defaultChecked={m?.minors_involved ?? false} className="size-4" /> {t("missions.minors")}</label>
      <Textarea id="mi_safe" name="safeguarding_note" label={t("fields.safeguarding")} defaultValue={m?.safeguarding_note ?? ""} maxLength={2000} rows={2} />
    </>
  );

  return (
    <>
      {yearNav}
      {s && (() => {
        const m = s.mission;
        const manage = manageBranches.some((branch) => branch.id === m.branch_id);
        const approve = access.can("evangelism.approve");
        const editable = manage && ["draft", "returned"].includes(m.status);
        const open = !["completed", "cancelled"].includes(m.status);
        const iTakePart = s.participants.some((row) => row.person_id === data.me);
        const team = s.participants.map((row) => ({ id: row.person_id, name: s.personName.get(row.person_id) ?? "—" }));
        const missing = s.summary?.missing ? MISSING_KEYS[s.summary.missing] : null;
        return (
          <>
            <Panel title={m.title} description={[t(`scopes.${m.scope}`), m.destination, m.host_partner_id ? partnerName.get(m.host_partner_id) : null, branchName.get(m.branch_id), `${day(m.starts_on)} – ${day(m.ends_on)}`].filter(Boolean).join(" · ")}>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/app/evangelism?tab=missions&year=${year}`} className="text-body-sm text-primary-700 underline-offset-2 hover:underline">← {t("missions.all")}</Link>
                <Badge tone={TONE[m.status]}>{t(`statuses.${m.status}`)}</Badge>
                {m.minors_involved && <Badge tone="warning">{t("campaigns.minors")}</Badge>}
              </div>
              {s.summary && (
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
                  <Kpi label={t("missions.team")} value={formatNumber(s.summary.participants, locale)} note={t("missions.confirmedCount", { count: s.summary.confirmed })} />
                  <Kpi label={t("missions.vetted")} value={formatNumber(s.summary.vetted, locale)} note={s.summary.minors ? t("missions.minorsCount", { count: s.summary.minors }) : undefined} />
                  <Kpi label={t("kpi.reached")} value={formatNumber(s.summary.reached, locale)} note={t("kpi.selfReported")} />
                  {manage && <Kpi label={t("campaign.spent")} value={usd(s.summary.paid_usd)} note={m.budget_usd ? t("campaign.ofBudget", { amount: usd(Number(m.budget_usd)) }) : undefined} />}
                </dl>
              )}
              {open && missing && <Notice tone="pending">{t("missions.missingTitle")} {t(`missions.missing.${missing}`)}</Notice>}
              {open && !missing && m.status !== "approved" && <Notice tone="success">{t("missions.ready")}</Notice>}
              <dl className="grid gap-3 text-body-sm md:grid-cols-2">
                {[["missions.purpose", m.purpose], ["missions.activities", m.activities_plan], ["missions.travel", m.travel], ["missions.accommodation", m.accommodation], ["missions.equipment", m.equipment], ["missions.emergency", m.emergency_plan], ["fields.safeguarding", m.safeguarding_note], ["campaign.evaluation", m.evaluation]]
                  .filter(([, value]) => value)
                  .map(([key, value]) => (
                    <div key={key}><dt className="text-neutral-600">{t(key as "missions.purpose")}</dt><dd className="whitespace-pre-line">{value}</dd></div>
                  ))}
                {m.leader_person_id && <div><dt className="text-neutral-600">{t("missions.leader")}</dt><dd>{s.personName.get(m.leader_person_id)}</dd></div>}
              </dl>
              {editable && (
                <details>
                  <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("campaign.edit")}</summary>
                  <ActionForm action={saveMission.bind(null, m.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                    {missionFields(m, team)}
                  </ActionForm>
                </details>
              )}
            </Panel>

            <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
              <Panel title={t("missions.team")} description={t("missions.teamBody")} className="xl:col-span-2">
                {s.participants.length === 0 ? <p className="text-body-sm text-neutral-600">{t("missions.noTeam")}</p> : (
                  <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                    {s.participants.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <span className="font-medium text-neutral-900">{s.personName.get(row.person_id) ?? "—"}</span> <span className="text-neutral-600">· {t(`roles.${row.role}`)}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {row.confirmed ? <Badge tone="success">{t("missions.confirmed")}</Badge> : <Badge>{t("missions.notConfirmed")}</Badge>}
                            {row.is_minor && <Badge tone="warning">{t("missions.minor")}</Badge>}
                            {row.safeguarding_checked && <Badge tone="info">{t("missions.vettedOne")}</Badge>}
                          </div>
                          {manage && (row.guardian_name || row.emergency_contact) && (
                            <p className="mt-1 text-caption text-neutral-600">{[row.guardian_name ? `${t("missions.guardian")}\u00a0: ${row.guardian_name}` : null, row.emergency_contact ? `${t("missions.emergencyContact")}\u00a0: ${row.emergency_contact}` : null].filter(Boolean).join(" · ")}</p>
                          )}
                        </div>
                        {manage && open && (
                          <div className="flex flex-wrap gap-1">
                            <ActionForm action={setParticipantFlag.bind(null, row.id)} labels={formLabels} submitLabel={row.confirmed ? t("missions.unconfirm") : t("missions.confirm")} variant="ghost" connected quiet>
                              <input type="hidden" name="flag" value="confirmed" />
                              <input type="hidden" name="value" value={row.confirmed ? "false" : "true"} />
                            </ActionForm>
                            {!row.is_minor && (
                              <ActionForm action={setParticipantFlag.bind(null, row.id)} labels={formLabels} submitLabel={row.safeguarding_checked ? t("missions.unvet") : t("missions.vet")} variant="ghost" connected quiet>
                                <input type="hidden" name="flag" value="safeguarding_checked" />
                                <input type="hidden" name="value" value={row.safeguarding_checked ? "false" : "true"} />
                              </ActionForm>
                            )}
                            <ActionForm action={removeParticipant.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {manage && open && (
                  <>
                    <form method="get" className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="tab" value="missions" />
                      <input type="hidden" name="m" value={m.id} />
                      <input type="hidden" name="year" value={year} />
                      <div className="min-w-56 flex-1"><Input id="mq" name="q" label={t("campaign.findPerson")} defaultValue={personQuery} minLength={2} maxLength={60} /></div>
                      <button type="submit" className={buttonClasses("secondary")}>{t("campaign.find")}</button>
                    </form>
                    {s.people.length > 0 && (
                      <ActionForm action={addParticipant.bind(null, m.id)} labels={formLabels} submitLabel={t("missions.addToTeam")} variant="secondary" connected resetOnSuccess>
                        <div className="grid gap-3 md:grid-cols-3">
                          <Select id="pa_person" name="person_id" label={t("missions.person")} defaultValue={s.people[0]?.id} required className="md:col-span-2">
                            {s.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                          </Select>
                          <Select id="pa_role" name="role" label={t("missions.role")} defaultValue="member">
                            {PARTICIPANT_ROLES.map((role) => <option key={role} value={role}>{t(`roles.${role}`)}</option>)}
                          </Select>
                          <Input id="pa_emerg" name="emergency_contact" label={t("missions.emergencyContact")} maxLength={200} className="md:col-span-3" />
                        </div>
                        <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="safeguarding_checked" className="size-4" /> {t("missions.vetHelp")}</label>
                        {m.minors_involved && (
                          <fieldset className="flex flex-col gap-2 rounded-md border border-neutral-200 p-3">
                            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="is_minor" className="size-4" /> {t("missions.isMinor")}</label>
                            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="guardian_consent" className="size-4" /> {t("missions.guardianConsent")}</label>
                            <Input id="pa_guard" name="guardian_name" label={t("missions.guardian")} maxLength={160} />
                          </fieldset>
                        )}
                      </ActionForm>
                    )}
                  </>
                )}
              </Panel>

              <Panel title={t("approval.title")}>
                <ol className="flex flex-col gap-2 border-l-2 border-neutral-200 pl-4 text-body-sm">
                  {s.approvals.map((row) => (
                    <li key={row.id}>
                      <span className="block font-medium text-neutral-900">{t(`decisions.${row.decision}`)}{row.note ? ` · ${row.note}` : ""}</span>
                      <span className="text-caption text-neutral-600">{row.actor_name} · {day(row.created_at.slice(0, 10))}</span>
                    </li>
                  ))}
                  {s.approvals.length === 0 && <li className="text-neutral-600">{t("approval.none")}</li>}
                </ol>
                {editable && !missing && <ActionForm action={submitForApproval.bind(null, "mission", m.id)} labels={formLabels} submitLabel={t("approval.submit")} connected quiet />}
                {approve && m.status === "submitted" && (
                  <ActionForm action={decide.bind(null, "mission", m.id)} labels={formLabels} submitLabel={t("approval.record")} variant="secondary" connected>
                    <Select id="mp_dec" name="decision" label={t("approval.decision")} defaultValue="approved">
                      <option value="approved">{t("approval.approve")}</option>
                      <option value="returned">{t("approval.return")}</option>
                    </Select>
                    <Input id="mp_note" name="note" label={t("approval.note")} maxLength={1000} />
                  </ActionForm>
                )}
                {manage && open && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{m.status === "approved" ? t("missions.close") : t("missions.cancel")}</summary>
                    <ActionForm action={decide.bind(null, "mission", m.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                      <Select id="mc_dec" name="decision" label={t("approval.decision")} defaultValue={m.status === "approved" ? "completed" : "cancelled"}>
                        {m.status === "approved" && <option value="completed">{t("decisions.completed")}</option>}
                        <option value="cancelled">{t("decisions.cancelled")}</option>
                      </Select>
                      <Textarea id="mc_note" name="note" label={t("campaign.evaluation")} maxLength={4000} rows={3} required />
                    </ActionForm>
                  </details>
                )}
              </Panel>
            </div>

            <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
              <Panel title={t("campaign.reports")}>
                {s.reports.length === 0 ? <p className="text-body-sm text-neutral-600">{t("campaign.noReports")}</p> : (
                  <ul className="flex flex-col gap-3">
                    {s.reports.map((row) => (
                      <li key={row.id} className="rounded-md border border-neutral-200 p-3 text-body-sm">
                        <p className="font-medium text-neutral-900">{t(`missionReportKinds.${row.kind}`)} · {day(row.report_on)}</p>
                        <p className="whitespace-pre-line text-neutral-800">{row.summary}</p>
                        {row.challenges && <p className="text-neutral-700">{t("campaign.challenges")}&nbsp;: {row.challenges}</p>}
                        <p className="text-caption text-neutral-600">{[row.by_name, row.people_reached !== null ? t("missions.reachedCount", { count: row.people_reached }) : null, row.expenditure_usd !== null ? usd(Number(row.expenditure_usd)) : null].filter(Boolean).join(" · ")}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {["approved", "completed"].includes(m.status) && (manage || iTakePart) && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("campaign.writeReport")}</summary>
                    <ActionForm action={addMissionReport.bind(null, m.id)} labels={formLabels} submitLabel={t("campaign.sendReport")} connected resetOnSuccess>
                      <div className="grid gap-3 md:grid-cols-4">
                        <Select id="mr_kind" name="kind" label={t("campaign.reportKind")} defaultValue="field">
                          <option value="field">{t("missionReportKinds.field")}</option>
                          <option value="final">{t("missionReportKinds.final")}</option>
                        </Select>
                        <Input id="mr_date" name="report_on" type="date" label={t("field.date")} defaultValue={today} max={today} required />
                        <Input id="mr_reached" name="people_reached" inputMode="numeric" label={t("field.reached")} />
                        <Input id="mr_spent" name="expenditure_usd" inputMode="decimal" label={t("campaign.spentUsd")} />
                      </div>
                      <Textarea id="mr_sum" name="summary" label={t("campaign.summary")} minLength={5} maxLength={4000} rows={3} required />
                      <Textarea id="mr_ch" name="challenges" label={t("campaign.challenges")} maxLength={2000} rows={2} />
                    </ActionForm>
                  </details>
                )}
              </Panel>
              {manage && (
                <Panel title={t("campaign.money")} description={t("missions.moneyBody")}>
                  {s.summary && s.summary.requests.length > 0 ? (
                    <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                      {s.summary.requests.map((row, index) => (
                        <li key={index} className="flex flex-wrap justify-between gap-2 py-2">
                          <span>{row.subject}<span className="block text-caption text-neutral-600">{row.reference}</span></span>
                          <span className="tabular-nums">{formatNumber(Number(row.amount), locale)}&nbsp;{row.currency} <Badge tone={row.status === "paid" ? "success" : row.status === "rejected" ? "danger" : "info"}>{t(`requestStatus.${row.status}`)}</Badge></span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-body-sm text-neutral-600">{t("campaign.noRequests")}</p>
                  )}
                  {m.status === "approved" ? (
                    <details>
                      <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("campaign.askFunds")}</summary>
                      <ActionForm action={requestMissionFunds.bind(null, m.id)} labels={formLabels} submitLabel={t("campaign.sendRequest")} confirm={t("campaign.sendRequestConfirm")} connected resetOnSuccess>
                        <div className="grid gap-3 md:grid-cols-3">
                          <Input id="mf_subject" name="subject" label={t("campaign.subject")} maxLength={120} required />
                          <Input id="mf_amount" name="amount" inputMode="decimal" label={t("campaign.amount")} required />
                          <Select id="mf_cur" name="currency" label={t("campaign.currency")} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
                          <Input id="mf_benef" name="beneficiary" label={t("campaign.payee")} maxLength={160} />
                          <Input id="mf_due" name="due_on" type="date" label={t("campaign.dueOn")} />
                        </div>
                        <Textarea id="mf_just" name="justification" label={t("campaign.justification")} minLength={15} maxLength={2000} rows={2} required />
                      </ActionForm>
                    </details>
                  ) : (
                    <p className="text-caption text-neutral-600">{t("missions.fundsAfterApproval")}</p>
                  )}
                </Panel>
              )}
            </div>
          </>
        );
      })()}

      {!s && (
        <Panel title={t("missions.title", { year })}>
          {ofYear.length === 0 ? <p className="text-body-sm text-neutral-600">{t("missions.none")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {ofYear.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <Link href={link(row.id)} className="min-w-0">
                    <span className="block font-medium text-neutral-900 hover:text-primary-700">{row.title}</span>
                    <span className="text-caption text-neutral-600">{[t(`scopes.${row.scope}`), row.destination, branchName.get(row.branch_id), `${day(row.starts_on)} – ${day(row.ends_on)}`].filter(Boolean).join(" · ")}</span>
                  </Link>
                  <span className="flex gap-1">{row.minors_involved && <Badge tone="warning">{t("campaigns.minors")}</Badge>}<Badge tone={TONE[row.status]}>{t(`statuses.${row.status}`)}</Badge></span>
                  <DeleteRecord kind="mission" id={row.id} allowed={canManage} />
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("missions.new")}</summary>
              <ActionForm action={saveMission.bind(null, null)} labels={formLabels} submitLabel={t("campaigns.create")} connected resetOnSuccess>
                {missionFields(null, [])}
              </ActionForm>
            </details>
          )}
        </Panel>
      )}

      {!s && (access.can("evangelism.view") || canManage) && (
        <Panel title={t("partners.title")} description={t("partners.body")}>
          {data.partners.length === 0 ? <p className="text-body-sm text-neutral-600">{t("partners.none")}</p> : (
            <ul className="grid gap-3 md:grid-cols-2">
              {data.partners.map((row) => (
                <li key={row.id} className="rounded-md border border-neutral-200 p-3 text-body-sm">
                  <p className="font-medium text-neutral-900">{row.name} <span className="font-normal text-neutral-600">· {t(`partnerKinds.${row.kind}`)}</span></p>
                  <p className="text-neutral-700">{[row.city, row.country].filter(Boolean).join(", ")}</p>
                  {(row.contact_name || row.phone || row.email) && <p className="text-caption text-neutral-600">{[row.contact_name, row.phone, row.email].filter(Boolean).join(" · ")}</p>}
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("partners.add")}</summary>
              <ActionForm action={addPartner} labels={formLabels} submitLabel={t("partners.addSubmit")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-3 md:grid-cols-3">
                  <Input id="pt_name" name="name" label={t("partners.name")} minLength={2} maxLength={160} required className="md:col-span-2" />
                  <Select id="pt_kind" name="kind" label={t("partners.kind")} defaultValue="host_church">
                    {PARTNER_KINDS.map((kind) => <option key={kind} value={kind}>{t(`partnerKinds.${kind}`)}</option>)}
                  </Select>
                  <Input id="pt_city" name="city" label={t("partners.city")} maxLength={120} />
                  <Input id="pt_country" name="country" label={t("partners.country")} maxLength={120} />
                  <Input id="pt_contact" name="contact_name" label={t("partners.contact")} maxLength={160} />
                  <Input id="pt_phone" name="phone" label={t("field.phone")} maxLength={40} />
                  <Input id="pt_email" name="email" type="email" label={t("field.email")} maxLength={200} />
                </div>
              </ActionForm>
            </details>
          )}
        </Panel>
      )}
    </>
  );
}

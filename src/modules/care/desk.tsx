import "server-only";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { addAvailability, assignPrayerRequest, confirmAppointment, openCase, reassignCase, removeAvailability, setAppointmentStatus, submitPrayerRequest, updatePrayerRequest, addAppointmentNote } from "@/modules/care/actions";
import { CareFollowUp } from "@/modules/care/follow-up";
import { slotLabel, weekdayName } from "@/modules/care/format";
import { APPOINTMENT_MODES, CASE_CATEGORIES, CASE_STATUSES, CLASSIFICATIONS, CONFIDENTIALITY, FOLLOW_UPS, PRAYER_CATEGORIES, PRAYER_STATUSES } from "@/modules/care/model";
import { loadCareDesk, loadCareTeams } from "@/modules/care/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { loadPeople } from "@/modules/operations/queries";
import { todayIn } from "@/modules/reading/model";

const CONF_TONE = { shared: "neutral", pastoral: "info", private: "warning" } as const;

/**
 * The pastoral desk. Every list here is what the database lets THIS reader see:
 * a case appears only for its lead and the people the lead named.
 */
export async function CareDesk({ only }: { only?: "appointments" } = {}) {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("care"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  const canPrayer = access.can("care.prayer.manage");
  const canCases = access.can("care.cases.open");
  const canAppointments = access.can("care.appointments.manage");
  const canReassign = access.can("care.cases.reassign");
  const canGrowth = access.can("discipleship.manage") || access.can("groups.manage");
  const pastoral = canPrayer || canCases || canAppointments || canReassign;
  if (!pastoral && !canGrowth && !access.can("care.dashboard") && !access.can("care.rules.manage")) return <NoAccess />;
  if (only === "appointments" && !canAppointments) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const desk = await loadCareDesk(access);
  if (!desk) return <Notice tone="error">{t("failed")}</Notice>;
  const myBranches = [...access.branchesFor("care.prayer.manage"), ...access.branchesFor("care.cases.open"), ...access.branchesFor("care.cases.reassign")].map((branch) => branch.id);
  const [teams, people] = await Promise.all([loadCareTeams(access, myBranches), canPrayer || canCases ? loadPeople(access) : []]);
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const teamOptions = (branchId: string, kind: "cases" | "prayer") =>
    (teams.get(branchId) ?? []).filter((member) => member[kind]).map((member) => (
      <option key={member.id} value={member.id}>
        {member.name}
      </option>
    ));
  const memberName = (branchId: string, id: string | null) => (id ? ((teams.get(branchId) ?? []).find((member) => member.id === id)?.name ?? "—") : null);
  const personOptions = people.map((person) => (
    <option key={person.id} value={person.id}>
      {person.name}
    </option>
  ));
  const requested = desk.appointments.filter((row) => row.status === "requested");
  const diary = desk.appointments.filter((row) => row.status === "confirmed" && row.starts_at);
  const availabilityBranches = access.branchesFor("care.appointments.manage");

  return (
    <>
      <PageHeader title={only ? t("interviews.title") : t("title")} description={only ? t("interviews.description") : t("description")} />
      {!only && canGrowth && (
        <nav aria-label={t("tools")} className="flex flex-wrap gap-2">
          {access.can("discipleship.manage") && (
            <Link href="/app/care/discipleship" className={buttonClasses("secondary")}>
              {t("toolLinks.discipleship")}
            </Link>
          )}
          {access.can("groups.manage") && (
            <Link href="/app/care/groups" className={buttonClasses("secondary")}>
              {t("toolLinks.groups")}
            </Link>
          )}
        </nav>
      )}
      {pastoral ? (
        <Notice tone="info" title={t("confidential.title")}>
          {t("confidential.body")}
        </Notice>
      ) : (
        <Notice tone="info" title={t("adminOnly.title")}>
          {t("adminOnly.body")}
        </Notice>
      )}
      {!only && <CareFollowUp access={access} locale={locale} today={todayIn(church.timeZone)} />}

      {!only && canPrayer && (
        <Panel title={t("prayer.title", { count: desk.prayers.length })} description={t("prayer.body")}>
          {desk.triage.length > 0 && (
            <div className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4">
              <p className="text-body font-semibold text-neutral-900">{t("prayer.triageTitle", { count: desk.triage.length })}</p>
              <p className="text-body-sm text-neutral-600">{t("prayer.triageBody")}</p>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {desk.triage.map((row) => (
                  <li key={row.request_id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                    <p className="text-body-sm text-neutral-900">
                      {[t(`categories.${oneOf(PRAYER_CATEGORIES, row.category, "other")}`), branchName.get(row.branch_id), formatLongDate(row.created_at.slice(0, 10), locale, "UTC")].filter(Boolean).join(" · ")}
                    </p>
                    <ActionForm action={assignPrayerRequest.bind(null, row.request_id)} labels={formLabels} submitLabel={t("prayer.assign")} variant="secondary" connected quiet>
                      <Select id={`tr_${row.request_id}`} name="profile_id" label={t("prayer.assignTo")} defaultValue="" required>
                        <option value="" disabled>—</option>
                        {teamOptions(row.branch_id, "prayer")}
                      </Select>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {desk.prayers.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("prayer.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {desk.prayers.map((row) => {
                const confidentiality = oneOf(CONFIDENTIALITY, row.confidentiality, "pastoral");
                const mineToFollow = row.assigned_profile_id === access.userId;
                return (
                  <li key={row.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                    <p className="text-body font-semibold text-neutral-900">{row.title}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={CONF_TONE[confidentiality]}>{t(`confidentiality.${confidentiality}`)}</Badge>
                      <Badge tone="neutral">{t(`prayerStatus.${oneOf(PRAYER_STATUSES, row.status, "submitted")}`)}</Badge>
                    </div>
                    <p className="text-body-sm text-neutral-600">
                      {[row.person, t(`categories.${oneOf(PRAYER_CATEGORIES, row.category, "other")}`), t(`followUps.${oneOf(FOLLOW_UPS, row.preferred_follow_up, "none")}`), formatLongDate(row.created_at.slice(0, 10), locale, "UTC"), row.assigned_profile_id ? t("prayer.heldBy", { name: memberName(row.branch_id, row.assigned_profile_id) ?? "—" }) : t("prayer.unassigned")].join(" · ")}
                    </p>
                    {row.description && <p className="whitespace-pre-line text-body text-neutral-900">{row.description}</p>}
                    <details className="rounded-md border border-neutral-200 p-3">
                      <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("prayer.follow")}</summary>
                      <div className="mt-3 flex flex-col gap-5">
                        {(row.confidentiality !== "private" || mineToFollow) && (
                          <ActionForm action={assignPrayerRequest.bind(null, row.id)} labels={formLabels} submitLabel={t("prayer.assign")} variant="secondary" connected quiet>
                            <Select id={`as_${row.id}`} name="profile_id" label={t("prayer.assignTo")} defaultValue={row.assigned_profile_id ?? ""} required>
                              <option value="" disabled>—</option>
                              {teamOptions(row.branch_id, "prayer")}
                            </Select>
                          </ActionForm>
                        )}
                        <ActionForm action={updatePrayerRequest.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected quiet>
                          <div className="grid gap-4 md:grid-cols-2">
                            <Select id={`st_${row.id}`} name="status" label={t("status")} defaultValue={row.status}>
                              {PRAYER_STATUSES.map((status) => (
                                <option key={status} value={status}>{t(`prayerStatus.${status}`)}</option>
                              ))}
                            </Select>
                            <Input id={`fu_${row.id}`} name="follow_up_on" type="date" label={t("followUpOn")} optionalLabel={t("optional")} defaultValue={row.follow_up_on ?? ""} />
                          </div>
                          <Textarea id={`on_${row.id}`} name="outcome_note" rows={2} label={t("prayer.outcome")} optionalLabel={t("optional")} defaultValue={row.outcome_note ?? ""} maxLength={2000} />
                        </ActionForm>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <details className="rounded-md border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("prayer.record")}</summary>
            <div className="mt-4">
              <ActionForm action={submitPrayerRequest} labels={formLabels} submitLabel={t("prayer.recordSubmit")} connected resetOnSuccess>
                <Select id="pr_person" name="person_id" label={t("person")} defaultValue="" required>
                  <option value="" disabled>—</option>
                  {personOptions}
                </Select>
                <Input id="pr_title" name="title" label={t("prayer.subject")} maxLength={160} required />
                <Textarea id="pr_description" name="description" rows={3} label={t("prayer.words")} optionalLabel={t("optional")} maxLength={4000} />
                <div className="grid gap-4 md:grid-cols-3">
                  <Select id="pr_category" name="category" label={t("category")} defaultValue="other">
                    {PRAYER_CATEGORIES.map((value) => (
                      <option key={value} value={value}>{t(`categories.${value}`)}</option>
                    ))}
                  </Select>
                  <Select id="pr_conf" name="confidentiality" label={t("confidentialityLabel")} defaultValue="pastoral">
                    {CONFIDENTIALITY.map((value) => (
                      <option key={value} value={value}>{t(`confidentiality.${value}`)}</option>
                    ))}
                  </Select>
                  <Select id="pr_follow" name="preferred_follow_up" label={t("followUpLabel")} defaultValue="prayer_only">
                    {FOLLOW_UPS.map((value) => (
                      <option key={value} value={value}>{t(`followUps.${value}`)}</option>
                    ))}
                  </Select>
                </div>
              </ActionForm>
            </div>
          </details>
        </Panel>
      )}

      {!only && canCases && (
        <Panel title={t("cases.title", { count: desk.cases.length })} description={t("cases.body")}>
          {desk.cases.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("cases.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {desk.cases.map((row) => (
                <li key={row.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                  <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                    <Link href={`/app/care/${row.id}`} className="text-body font-semibold text-link underline underline-offset-4">
                      {row.reference} · {row.person}
                    </Link>
                    <p className="text-body-sm text-neutral-600">
                      {[t(`caseCategories.${oneOf(CASE_CATEGORIES, row.category, "other")}`), row.isLead ? t("cases.lead") : t("cases.named"), row.next_follow_up_on ? t("cases.nextOn", { date: formatLongDate(row.next_follow_up_on, locale, "UTC") }) : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {row.classification === "highly_confidential" && <Badge tone="warning">{t("classifications.highly_confidential")}</Badge>}
                  <Badge tone={row.status === "resolved" || row.status === "closed" ? "neutral" : "info"}>{t(`caseStatus.${oneOf(CASE_STATUSES, row.status, "open")}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
          <details className="rounded-md border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("cases.open")}</summary>
            <div className="mt-4">
              <ActionForm action={openCase} labels={formLabels} submitLabel={t("cases.openSubmit")} connected redirectTo="/app/care/{id}">
                <Select id="case_person" name="person_id" label={t("person")} defaultValue="" required>
                  <option value="" disabled>—</option>
                  {personOptions}
                </Select>
                <div className="grid gap-4 md:grid-cols-2">
                  <Select id="case_category" name="category" label={t("category")} defaultValue="other">
                    {CASE_CATEGORIES.map((value) => (
                      <option key={value} value={value}>{t(`caseCategories.${value}`)}</option>
                    ))}
                  </Select>
                  <Select id="case_class" name="classification" label={t("classificationLabel")} helper={t("classificationHelper")} defaultValue="confidential">
                    {CLASSIFICATIONS.map((value) => (
                      <option key={value} value={value}>{t(`classifications.${value}`)}</option>
                    ))}
                  </Select>
                </div>
                <Input id="case_summary" name="summary" label={t("cases.summary")} helper={t("cases.summaryHelper")} optionalLabel={t("optional")} maxLength={300} />
              </ActionForm>
            </div>
          </details>
        </Panel>
      )}

      {canAppointments && (
        <Panel title={t("appointments.title")} description={t("appointments.body")}>
          {requested.length > 0 && (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {requested.map((row) => (
                <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 text-body font-semibold text-neutral-900">{row.person}</p>
                    <Badge tone="warning">{t("appointmentStatus.requested")}</Badge>
                  </div>
                  <p className="text-body-sm text-neutral-600">{[t(`modes.${oneOf(APPOINTMENT_MODES, row.mode, "in_person")}`), row.topic, row.preferred_times].filter(Boolean).join(" · ")}</p>
                  <ActionForm action={confirmAppointment.bind(null, row.id)} labels={formLabels} submitLabel={t("appointments.take")} connected quiet>
                    <div className="grid gap-4 md:grid-cols-4">
                      <Input id={`d_${row.id}`} name="date" type="date" label={t("date")} required />
                      <Input id={`f_${row.id}`} name="from" type="time" label={t("from")} required />
                      <Input id={`t_${row.id}`} name="to" type="time" label={t("to")} required />
                      <Select id={`m_${row.id}`} name="mode" label={t("mode")} defaultValue={row.mode}>
                        {APPOINTMENT_MODES.map((value) => (
                          <option key={value} value={value}>{t(`modes.${value}`)}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Input id={`l_${row.id}`} name="location" label={t("appointments.location")} optionalLabel={t("optional")} maxLength={200} />
                      <Input id={`k_${row.id}`} name="meeting_link" type="url" label={t("appointments.link")} optionalLabel={t("optional")} maxLength={500} />
                    </div>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          <p className="text-body font-semibold text-neutral-900">{t("appointments.diary")}</p>
          {diary.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("appointments.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {diary.map((row) => (
                <li key={row.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                  <p className="text-body font-semibold text-neutral-900">{row.person}</p>
                  <p className="text-body-sm text-neutral-600">
                    {[slotLabel(row.starts_at ?? row.created_at, row.ends_at, locale, church.timeZone), t(`modes.${oneOf(APPOINTMENT_MODES, row.mode, "in_person")}`), row.location, row.topic].filter(Boolean).join(" · ")}
                  </p>
                  <details className="rounded-md border border-neutral-200 p-3">
                    <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("appointments.manage")}</summary>
                    <div className="mt-3 flex flex-col gap-5">
                      <div className="flex flex-wrap items-start gap-3">
                        <ActionForm action={setAppointmentStatus.bind(null, row.id, "completed")} labels={formLabels} submitLabel={t("appointments.completed")} variant="secondary" connected quiet />
                        <ActionForm action={setAppointmentStatus.bind(null, row.id, "missed")} labels={formLabels} submitLabel={t("appointments.missed")} variant="ghost" connected quiet />
                        <ActionForm action={setAppointmentStatus.bind(null, row.id, "cancelled")} labels={formLabels} submitLabel={t("appointments.cancel")} variant="ghost" confirm={t("appointments.cancelConfirm")} connected quiet />
                      </div>
                      <ActionForm action={confirmAppointment.bind(null, row.id)} labels={formLabels} submitLabel={t("appointments.move")} variant="secondary" connected quiet>
                        <div className="grid gap-4 md:grid-cols-3">
                          <Input id={`rd_${row.id}`} name="date" type="date" label={t("date")} required />
                          <Input id={`rf_${row.id}`} name="from" type="time" label={t("from")} required />
                          <Input id={`rt_${row.id}`} name="to" type="time" label={t("to")} required />
                        </div>
                        <input type="hidden" name="mode" value={oneOf(APPOINTMENT_MODES, row.mode, "in_person")} />
                        <input type="hidden" name="location" value={row.location ?? ""} />
                        <input type="hidden" name="meeting_link" value={row.meeting_link ?? ""} />
                      </ActionForm>
                      <ActionForm action={addAppointmentNote.bind(null, row.id)} labels={formLabels} submitLabel={t("appointments.noteSubmit")} variant="secondary" connected quiet resetOnSuccess>
                        <Textarea id={`an_${row.id}`} name="body" rows={2} label={t("appointments.note")} helper={t("appointments.noteHelper")} maxLength={8000} required />
                      </ActionForm>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <p className="text-body font-semibold text-neutral-900">{t("availability.title")}</p>
          {desk.availability.length > 0 && (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {desk.availability.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <p className="text-body text-neutral-900">
                    {weekdayName(row.weekday, locale)} · {row.starts.slice(0, 5)} – {row.ends.slice(0, 5)}
                  </p>
                  <ActionForm action={removeAvailability.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
                </li>
              ))}
            </ul>
          )}
          {availabilityBranches.length > 0 && (
            <ActionForm action={addAvailability} labels={formLabels} submitLabel={t("availability.add")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-4 md:grid-cols-4">
                <Select id="av_day" name="weekday" label={t("availability.day")} defaultValue="6">
                  {[1, 2, 3, 4, 5, 6, 0].map((weekday) => (
                    <option key={weekday} value={weekday}>{weekdayName(weekday, locale)}</option>
                  ))}
                </Select>
                <Input id="av_from" name="starts" type="time" label={t("from")} required />
                <Input id="av_to" name="ends" type="time" label={t("to")} required />
                <Select id="av_branch" name="branch_id" label={t("branch")} defaultValue={availabilityBranches[0].id}>
                  {availabilityBranches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.name}</option>
                  ))}
                </Select>
              </div>
              <input type="hidden" name="mode" value="both" />
            </ActionForm>
          )}
        </Panel>
      )}

      {!only && canReassign && (
        <Panel title={t("register.title")} description={t("register.body")}>
          {desk.register.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("register.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {desk.register.map((row) => (
                <li key={row.case_id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 text-body text-neutral-900">
                      <span className="font-semibold">{row.reference}</span> · {branchName.get(row.branch_id) ?? "—"} · {memberName(row.branch_id, row.lead_profile_id) ?? t("register.unknownLead")}
                    </p>
                    {!row.lead_active && <Badge tone="danger">{t("register.leadGone")}</Badge>}
                    <Badge tone="neutral">{t(`caseStatus.${oneOf(CASE_STATUSES, row.status, "open")}`)}</Badge>
                  </div>
                  <details className="rounded-md border border-neutral-200 p-3">
                    <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("register.handOver")}</summary>
                    <div className="mt-3">
                      <ActionForm action={reassignCase.bind(null, row.case_id)} labels={formLabels} submitLabel={t("register.handOverSubmit")} variant="secondary" confirm={t("register.confirm")} connected quiet>
                        <Select id={`nl_${row.case_id}`} name="profile_id" label={t("register.newLead")} defaultValue="" required>
                          <option value="" disabled>—</option>
                          {teamOptions(row.branch_id, "cases")}
                        </Select>
                        <Input id={`rr_${row.case_id}`} name="reason" label={t("register.reason")} maxLength={300} required />
                      </ActionForm>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </>
  );
}

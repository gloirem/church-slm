import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { loadPeople } from "@/modules/operations/queries";
import {
  addCalendarEntry,
  addDelegate,
  addGuestSpeaker,
  addPreachingSlot,
  createSermonDraft,
  createYearPlan,
  recordInvitation,
  removeCalendarEntry,
  removeDelegate,
  saveYearPlanMonth,
  setInvitationStatus,
  setPreachingStatus,
  updateYearPlan,
} from "@/modules/planning/actions";
import { ENTRY_KINDS, groupByDay, INVITATION_STATUSES, OPEN_INVITATION, SLOT_STATUSES, statusesFor } from "@/modules/planning/model";
import { loadCalendars, loadPlanning, loadSermonDrafts } from "@/modules/planning/queries";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("planning");
  return { title: t("title") };
}

/** Pastoral planning: the pastor's agenda, the year, who preaches when, invitations, sermon drafts. */
export default async function PlanningPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("planning"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return access.can("planning.view") || access.can("planning.calendar") ? <Notice tone="info">{t("preview")}</Notice> : <NoAccess />;
  await connection();
  const today = todayIn(church.timeZone);
  const from = new Date(`${today}T00:00:00Z`).toISOString();
  const to = new Date(Date.parse(from) + 21 * 86_400_000).toISOString();
  const canView = access.can("planning.view");
  const canManage = access.can("planning.manage");
  const canDraft = access.can("sermons.draft");
  const [agenda, planning, drafts, people] = await Promise.all([
    loadCalendars(access, from, to),
    canView ? loadPlanning(access, today) : null,
    canDraft ? loadSermonDrafts(access) : [],
    canManage ? loadPeople(access) : [],
  ]);
  if (agenda.calendars.length === 0 && !canView && !canDraft) return <NoAccess />;
  const manageBranches = access.branchesFor("planning.manage");
  const orgManager = manageBranches.length === access.branches.length && canManage;
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const time = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone: church.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
  const ownCalendar = agenda.calendars.find((calendar) => calendar.mine);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />

      {agenda.calendars.map((calendar) => (
        <Panel key={calendar.ownerId} title={calendar.mine ? t("agenda.mine") : t("agenda.of", { name: calendar.name })} description={t(calendar.mine ? "agenda.bodyMine" : "agenda.bodyDelegate")}>
          {calendar.entries.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("agenda.none")}</p>
          ) : (
            <div className="flex flex-col gap-5">
              {groupByDay(calendar.entries, church.timeZone).map(({ day, rows }) => (
                <section key={day} className="flex flex-col gap-2">
                  <h3 className="text-body-sm font-semibold text-neutral-600">{formatLongDate(day, locale, "UTC")}</h3>
                  <ul className="flex flex-col divide-y divide-neutral-200">
                    {rows.map((row) => (
                      <li key={row.entry_id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                        <p className="shrink-0 text-body-sm text-neutral-600 tabular-nums sm:w-32">
                          {Date.parse(row.ends_at) - Date.parse(row.starts_at) >= 86_400_000 && time(row.starts_at) === time(row.ends_at) ? t("agenda.allDay") : `${time(row.starts_at)} – ${time(row.ends_at)}`}
                        </p>
                        <p className="min-w-0 flex-1 text-body text-neutral-900">
                          <span className="font-medium">{row.title ?? t("agenda.busy")}</span>
                          <span className="text-body-sm text-neutral-600">
                            {[row.source === "counselling" ? t("agenda.counselling") : row.title ? t(`kinds.${oneOf(ENTRY_KINDS, row.kind, "other")}`) : null, row.place].filter(Boolean).map((part) => ` · ${part}`).join("")}
                          </span>
                        </p>
                        {(row.conflict || (row.is_private && row.title)) && (
                          <div className="flex flex-wrap gap-2">
                            {row.conflict && <Badge tone="warning">{t("agenda.conflict")}</Badge>}
                            {row.is_private && row.title && <Badge tone="neutral">{t("agenda.private")}</Badge>}
                          </div>
                        )}
                        {calendar.mine && row.source === "entry" && (
                          <ActionForm action={removeCalendarEntry.bind(null, row.entry_id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("agenda.removeConfirm")} connected quiet />
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
          {calendar.canBook && (
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("agenda.add")}</summary>
              <div className="mt-4">
                <ActionForm action={addCalendarEntry} labels={formLabels} submitLabel={t("agenda.addSubmit")} connected resetOnSuccess>
                  <input type="hidden" name="owner" value={calendar.ownerId} />
                  <Input id={`et_${calendar.ownerId}`} name="title" label={t("agenda.what")} maxLength={160} required />
                  <div className="grid gap-4 md:grid-cols-4">
                    <Input id={`ed_${calendar.ownerId}`} name="date" type="date" label={t("date")} defaultValue={today} required />
                    <Input id={`ef_${calendar.ownerId}`} name="from" type="time" label={t("from")} required />
                    <Input id={`eo_${calendar.ownerId}`} name="to" type="time" label={t("to")} required />
                    <Select id={`ek_${calendar.ownerId}`} name="kind" label={t("agenda.kind")} defaultValue="meeting">
                      {ENTRY_KINDS.map((kind) => (
                        <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Input id={`ep_${calendar.ownerId}`} name="place" label={t("place")} optionalLabel={t("optional")} maxLength={200} />
                    {calendar.mine && (
                      <Select id={`ev_${calendar.ownerId}`} name="visibility" label={t("agenda.visibility")} helper={t("agenda.visibilityHelper")} defaultValue="delegates">
                        <option value="delegates">{t("agenda.visible")}</option>
                        <option value="private">{t("agenda.private")}</option>
                      </Select>
                    )}
                  </div>
                </ActionForm>
              </div>
            </details>
          )}
        </Panel>
      ))}

      {ownCalendar && (
        <Panel title={t("delegates.title")} description={t("delegates.body")}>
          {agenda.delegates.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("delegates.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {agenda.delegates.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <p className="text-body text-neutral-900">{row.name}</p>
                  <ActionForm action={removeDelegate.bind(null, row.id)} labels={formLabels} submitLabel={t("delegates.remove")} variant="ghost" confirm={t("delegates.removeConfirm")} connected quiet />
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addDelegate} labels={formLabels} submitLabel={t("delegates.add")} variant="secondary" connected resetOnSuccess>
            <Select id="delegate_profile_id" name="delegate_profile_id" label={t("delegates.who")} defaultValue="" required>
              <option value="" disabled>—</option>
              {agenda.staff.filter((person) => person.id !== access.userId && !agenda.delegates.some((row) => row.profileId === person.id)).map((person) => (
                <option key={person.id} value={person.id}>{person.name}</option>
              ))}
            </Select>
          </ActionForm>
        </Panel>
      )}

      {planning && (
        <Panel title={t("schedule.title")} description={t("schedule.body")}>
          {planning.slots.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("schedule.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {planning.slots.map((slot) => {
                const status = oneOf(SLOT_STATUSES, slot.status, "planned");
                const mine = manageBranches.some((branch) => branch.id === slot.branch_id);
                return (
                  <li key={slot.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                    <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                      <p className="text-body font-medium text-neutral-900">
                        {formatLongDate(slot.service_date, locale, "UTC")} · {slot.preacher ?? t("schedule.open")}
                        {slot.guest && ` (${t("schedule.guest")})`}
                      </p>
                      <p className="text-body-sm text-neutral-600">{[slot.service_label, branchName.get(slot.branch_id), slot.title, slot.passage, slot.series].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Badge tone={status === "confirmed" || status === "done" ? "success" : status === "cancelled" ? "neutral" : "info"}>{t(`slotStatus.${status}`)}</Badge>
                    {mine && (
                      <ActionForm action={setPreachingStatus.bind(null, slot.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected quiet>
                        <Select id={`ss_${slot.id}`} name="status" label={t("status")} defaultValue={status}>
                          {SLOT_STATUSES.map((value) => (
                            <option key={value} value={value}>{t(`slotStatus.${value}`)}</option>
                          ))}
                        </Select>
                      </ActionForm>
                    )}
                    <DeleteRecord kind="preaching" id={slot.id} allowed={mine} />
                  </li>
                );
              })}
            </ul>
          )}
          {manageBranches.length > 0 && (
            <>
              <details className="rounded-md border border-neutral-200 p-4">
                <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("schedule.add")}</summary>
                <div className="mt-4">
                  <ActionForm action={addPreachingSlot} labels={formLabels} submitLabel={t("schedule.addSubmit")} connected resetOnSuccess>
                    <div className="grid gap-4 md:grid-cols-3">
                      <Input id="service_date" name="service_date" type="date" label={t("date")} required />
                      <Input id="service_label" name="service_label" label={t("schedule.service")} defaultValue={t("schedule.serviceDefault")} maxLength={120} required />
                      <Select id="slot_branch" name="branch_id" label={t("branch")} defaultValue={manageBranches[0].id}>
                        {manageBranches.map((branch) => (
                          <option key={branch.id} value={branch.id}>{branch.name}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Select id="preacher_person_id" name="preacher_person_id" label={t("schedule.preacher")} optionalLabel={t("optional")} defaultValue="">
                        <option value="">—</option>
                        {people.map((person) => (
                          <option key={person.id} value={person.id}>{person.name}</option>
                        ))}
                      </Select>
                      <Select id="guest_speaker_id" name="guest_speaker_id" label={t("schedule.orGuest")} optionalLabel={t("optional")} defaultValue="">
                        <option value="">—</option>
                        {planning.guests.map((guest) => (
                          <option key={guest.id} value={guest.id}>{guest.name}</option>
                        ))}
                      </Select>
                      <Input id="passage" name="passage" label={t("passage")} optionalLabel={t("optional")} maxLength={200} />
                      <Input id="series" name="series" label={t("series")} optionalLabel={t("optional")} maxLength={200} />
                    </div>
                    <Input id="slot_title" name="title" label={t("schedule.sermonTitle")} optionalLabel={t("optional")} maxLength={200} />
                  </ActionForm>
                </div>
              </details>
              <details className="rounded-md border border-neutral-200 p-4">
                <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("guests.add", { count: planning.guests.length })}</summary>
                <div className="mt-4">
                  <ActionForm action={addGuestSpeaker} labels={formLabels} submitLabel={t("guests.addSubmit")} connected resetOnSuccess>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Input id="guest_name" name="name" label={t("guests.name")} maxLength={160} required />
                      <Input id="guest_church" name="church" label={t("guests.church")} optionalLabel={t("optional")} maxLength={200} />
                      <Input id="guest_phone" name="phone" type="tel" label={t("guests.phone")} optionalLabel={t("optional")} maxLength={40} />
                      <Input id="guest_email" name="email" type="email" label={t("guests.email")} optionalLabel={t("optional")} maxLength={200} />
                    </div>
                  </ActionForm>
                  <ul className="mt-4 flex flex-col divide-y divide-neutral-200">
                    {planning.guests.map((guest) => (
                      <li key={guest.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-sm text-neutral-900">
                        {guest.name}
                        <DeleteRecord kind="guest" id={guest.id} allowed={true} />
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </>
          )}
        </Panel>
      )}

      {planning &&
        planning.plans.map((plan) => (
          <Panel key={plan.id} title={t("year.title", { year: plan.year, theme: plan.theme })} description={plan.objectives ?? undefined}>
            <div>
              <Badge tone={plan.status === "approved" ? "success" : "info"}>{t(plan.status === "approved" ? "year.approved" : "year.draft")}</Badge>
            </div>
            <ol className="grid gap-x-6 gap-y-3 md:grid-cols-2">
              {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => {
                const item = plan.items.find((row) => row.month === month);
                return (
                  <li key={month} className="flex flex-col gap-1 border-b border-neutral-200 pb-3">
                    <p className="text-body-sm font-semibold text-neutral-600 capitalize">{monthName(month)}</p>
                    <p className="text-body text-neutral-900">{item?.series ?? "—"}</p>
                    {item?.focus && <p className="text-body-sm text-neutral-600">{item.focus}</p>}
                  </li>
                );
              })}
            </ol>
            {orgManager && (
              <div className="grid gap-4 md:grid-cols-2">
                <details className="rounded-md border border-neutral-200 p-4">
                  <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("year.month")}</summary>
                  <div className="mt-4">
                    <ActionForm action={saveYearPlanMonth.bind(null, plan.id)} labels={formLabels} submitLabel={t("save")} connected>
                      <Select id={`ym_${plan.id}`} name="month" label={t("year.monthLabel")} defaultValue="1">
                        {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                          <option key={month} value={month}>{monthName(month)}</option>
                        ))}
                      </Select>
                      <Input id={`ys_${plan.id}`} name="series" label={t("series")} maxLength={200} />
                      <Textarea id={`yf_${plan.id}`} name="focus" rows={2} label={t("year.focus")} optionalLabel={t("optional")} maxLength={600} />
                    </ActionForm>
                  </div>
                </details>
                <details className="rounded-md border border-neutral-200 p-4">
                  <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("year.edit")}</summary>
                  <div className="mt-4">
                    <ActionForm action={updateYearPlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("save")} connected>
                      <Input id={`yt_${plan.id}`} name="theme" label={t("year.theme")} defaultValue={plan.theme} maxLength={200} required />
                      <Textarea id={`yo_${plan.id}`} name="objectives" rows={3} label={t("year.objectives")} optionalLabel={t("optional")} defaultValue={plan.objectives ?? ""} maxLength={3000} />
                      <Select id={`yst_${plan.id}`} name="status" label={t("status")} defaultValue={plan.status}>
                        <option value="draft">{t("year.draft")}</option>
                        <option value="approved">{t("year.approved")}</option>
                      </Select>
                    </ActionForm>
                  </div>
                </details>
              </div>
            )}
          </Panel>
        ))}
      {planning && orgManager && (
        <Panel title={t("year.create")}>
          <ActionForm action={createYearPlan} labels={formLabels} submitLabel={t("year.createSubmit")} connected resetOnSuccess>
            <div className="grid gap-4 md:grid-cols-4">
              <Input id="year" name="year" type="number" inputMode="numeric" min={2020} max={2100} label={t("year.year")} defaultValue={Number(today.slice(0, 4)) + (today.slice(5, 7) >= "10" ? 1 : 0)} required />
              <div className="md:col-span-3">
                <Input id="theme" name="theme" label={t("year.theme")} maxLength={200} required />
              </div>
            </div>
            <Textarea id="objectives" name="objectives" rows={3} label={t("year.objectives")} optionalLabel={t("optional")} maxLength={3000} />
          </ActionForm>
        </Panel>
      )}

      {planning && (orgManager || planning.invitations.length > 0) && (
        <Panel title={t("invitations.title")} description={t("invitations.body")}>
          {planning.invitations.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("invitations.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {planning.invitations.map((row) => (
                <li key={row.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                  <p className="text-body font-semibold text-neutral-900">{row.counterpart}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={row.direction === "incoming" ? "info" : "neutral"}>{t(`invitations.${row.direction === "incoming" ? "incoming" : "outgoing"}`)}</Badge>
                    <Badge tone={OPEN_INVITATION(row.status) ? "warning" : "neutral"}>{t(`invitationStatus.${oneOf(INVITATION_STATUSES, row.status, "received")}`)}</Badge>
                  </div>
                  <p className="text-body-sm text-neutral-600">
                    {[formatLongDate(row.event_date, locale, "UTC") + (row.end_date && row.end_date !== row.event_date ? ` → ${formatLongDate(row.end_date, locale, "UTC")}` : ""), row.place, row.theme, row.pastor_profile_id ? t("invitations.for", { name: agenda.staff.find((person) => person.id === row.pastor_profile_id)?.name ?? "—" }) : null].filter(Boolean).join(" · ")}
                  </p>
                  {row.note && <p className="whitespace-pre-line text-body-sm text-neutral-900">{row.note}</p>}
                  {row.clashes.length > 0 && (
                    <Notice tone="pending" title={t("invitations.clashTitle")}>
                      {row.clashes.map((clash) => `${formatLongDate(clash.service_date, locale, "UTC")} (${clash.service_label})`).join(" · ")}
                    </Notice>
                  )}
                  <ActionForm action={setInvitationStatus.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected quiet>
                    <input type="hidden" name="direction" value={row.direction} />
                    <Select id={`is_${row.id}`} name="status" label={t("status")} defaultValue={row.status}>
                      {statusesFor(row.direction).map((value) => (
                        <option key={value} value={value}>{t(`invitationStatus.${oneOf(INVITATION_STATUSES, value, "received")}`)}</option>
                      ))}
                    </Select>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          {orgManager && (
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("invitations.add")}</summary>
              <div className="mt-4">
                <ActionForm action={recordInvitation} labels={formLabels} submitLabel={t("invitations.addSubmit")} connected resetOnSuccess>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Select id="direction" name="direction" label={t("invitations.direction")} defaultValue="incoming">
                      <option value="incoming">{t("invitations.incomingLong")}</option>
                      <option value="outgoing">{t("invitations.outgoingLong")}</option>
                    </Select>
                    <Input id="counterpart" name="counterpart" label={t("invitations.counterpart")} helper={t("invitations.counterpartHelper")} maxLength={200} required />
                    <Input id="event_date" name="event_date" type="date" label={t("date")} required />
                    <Input id="end_date" name="end_date" type="date" label={t("invitations.until")} optionalLabel={t("optional")} />
                    <Input id="inv_place" name="place" label={t("place")} optionalLabel={t("optional")} maxLength={200} />
                    <Select id="pastor_profile_id" name="pastor_profile_id" label={t("invitations.pastor")} helper={t("invitations.pastorHelper")} optionalLabel={t("optional")} defaultValue="">
                      <option value="">—</option>
                      {agenda.staff.map((person) => (
                        <option key={person.id} value={person.id}>{person.name}</option>
                      ))}
                    </Select>
                  </div>
                  <Input id="inv_theme" name="theme" label={t("invitations.theme")} optionalLabel={t("optional")} maxLength={300} />
                  <Textarea id="inv_note" name="note" rows={2} label={t("invitations.note")} optionalLabel={t("optional")} maxLength={1000} />
                </ActionForm>
              </div>
            </details>
          )}
          <p className="text-body-sm text-neutral-600">{t("invitations.sentNote")}</p>
        </Panel>
      )}

      {canDraft && (
        <Panel title={t("drafts.title")} description={t("drafts.body")}>
          {drafts.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("drafts.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {drafts.map((draft) => (
                <li key={draft.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link href={`/app/planning/${draft.id}`} className="text-body font-semibold text-link underline underline-offset-4">{draft.title}</Link>
                    <p className="text-body-sm text-neutral-600">
                      {[draft.passage, draft.preach_on ? t("drafts.preachOn", { date: formatLongDate(draft.preach_on, locale, "UTC") }) : null, t("drafts.savedOn", { date: formatLongDate(draft.updated_at.slice(0, 10), locale, "UTC") })].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Badge tone={draft.status === "final" ? "success" : "info"}>{t(draft.status === "final" ? "drafts.final" : "drafts.draft")}</Badge>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={createSermonDraft} labels={formLabels} submitLabel={t("drafts.create")} connected redirectTo="/app/planning/{id}">
            <Input id="draft_title" name="title" label={t("drafts.titleLabel")} maxLength={200} required />
            <div className="grid gap-4 md:grid-cols-2">
              <Input id="draft_passage" name="passage" label={t("passage")} optionalLabel={t("optional")} maxLength={300} />
              <Input id="draft_theme" name="theme" label={t("drafts.theme")} optionalLabel={t("optional")} maxLength={300} />
            </div>
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

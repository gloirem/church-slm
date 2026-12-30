import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/components/ui/cn";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { addDays, defaultYear, yearOf } from "@/modules/activities/model";
import { editsCalendar, loadActivities, loadActivityParts, seesCalendar } from "@/modules/activities/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { oneOf } from "@/modules/operations/model";
import { loadPeople } from "@/modules/operations/queries";
import {
  addGuestSpeaker,
  addPreachingSlot,
  createSermonDraft,
  createYearPlan,
  recordInvitation,
  saveYearPlanMonth,
  setInvitationStatus,
  setPreachingStatus,
  updateYearPlan,
} from "@/modules/planning/actions";
import { CallsPanel } from "@/modules/planning/calls-panel";
import { ChurchDays, ProgrammePanel } from "@/modules/planning/programme-panel";
import { INVITATION_STATUSES, OPEN_INVITATION, PLANNING_TABS, SLOT_STATUSES, statusesFor, type PlanningTab } from "@/modules/planning/model";
import { CalendarPanel } from "@/modules/planning/calendar-panel";
import { SharePanel } from "@/modules/planning/share-panel";
import { loadCalendars, loadCalls, loadContacts, loadPlanning, loadPublicKey, loadSermonDrafts } from "@/modules/planning/queries";
import { StudySection } from "@/modules/study/section";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Props = PageProps<"/[church]/[locale]/app/planning">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("planning");
  return { title: t("title") };
}

/** Pastoral planning, one part at a time: who to call back, the year, the agenda, the preaching. */
export default async function PlanningPage({ searchParams }: Props) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("planning"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return access.can("planning.view") || access.can("planning.calendar") ? <Notice tone="info">{t("preview")}</Notice> : <NoAccess />;
  await connection();
  const today = todayIn(church.timeZone);
  const from = new Date(`${today}T00:00:00Z`).toISOString();
  const to = new Date(Date.parse(from) + 21 * 86_400_000).toISOString();
  const canView = access.can("planning.view");
  const canManage = access.can("planning.manage");
  const canDraft = access.can("sermons.draft");
  const keepsAgenda = access.can("planning.calendar");
  const seesYear = canView || seesCalendar(access);
  const [agenda, calls] = await Promise.all([loadCalendars(access, from, to), keepsAgenda ? loadCalls(access) : []]);
  const open: Record<PlanningTab, boolean> = { calls: keepsAgenda, programme: seesYear, agenda: agenda.calendars.length > 0, preaching: canView || canDraft };
  const tabs = PLANNING_TABS.filter((key) => open[key]);
  if (tabs.length === 0) return <NoAccess />;
  const asked = Array.isArray(query.v) ? query.v[0] : query.v;
  const tab = tabs.find((key) => key === asked) ?? tabs[0];
  const [planning, drafts, people, contacts, activities, publicKey] = await Promise.all([
    canView && (tab === "preaching" || tab === "programme") ? loadPlanning(access, today) : null,
    canDraft && tab === "preaching" ? loadSermonDrafts(access) : [],
    canManage && tab === "preaching" ? loadPeople(access) : [],
    tab === "calls" ? loadContacts(access) : [],
    seesCalendar(access) && (tab === "programme" || tab === "agenda") ? loadActivities(access) : [],
    tab === "calls" ? loadPublicKey(access) : null,
  ]);
  const thisYear = Number(today.slice(0, 4));
  const years = [...new Set([thisYear, thisYear + 1, ...activities.map(yearOf)])].sort();
  const askedYear = Number(Array.isArray(query.y) ? query.y[0] : query.y);
  const year = years.includes(askedYear) ? askedYear : defaultYear(today, activities.map(yearOf));
  const ofYear = activities.filter((row) => yearOf(row) === year);
  const { speakers } = await loadActivityParts(access, tab === "programme" ? ofYear.map((row) => row.id) : []);
  const editBranches = access.branches.filter((branch) => ["events.manage", "events.approve"].some((code) => access.branchesFor(code as "events.manage").some((row) => row.id === branch.id)));
  const waiting = calls.filter((row) => !row.done_at && row.call_on <= today).length;
  const manageBranches = access.branchesFor("planning.manage");
  const orgManager = manageBranches.length === access.branches.length && canManage;
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
  const ownCalendar = agenda.calendars.find((calendar) => calendar.mine);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />

      <nav aria-label={t("title")} className="flex flex-wrap gap-2 print:hidden">
        {tabs.map((key) => (
          <Link key={key} href={`/app/planning?v=${key}`} aria-current={key === tab ? "page" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 text-body-sm font-bold", key === tab ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50")} style={key === tab ? { background: "var(--button-fill)" } : undefined}>
            {t(`tabs.${key}`)}
            {key === "calls" && waiting > 0 && <span className="rounded-full bg-danger px-2 text-caption text-white">{waiting}</span>}
          </Link>
        ))}
      </nav>

      {tab === "calls" && <CallsPanel calls={calls} contacts={contacts} publicKey={publicKey} today={today} locale={locale} timeZone={church.timeZone} canNote={access.can("care.appointments.manage") || access.can("care.interviews.all")} formLabels={formLabels} />}

      {tab === "programme" && seesCalendar(access) && <ProgrammePanel activities={ofYear} speakers={speakers} year={year} years={years} today={today} branches={editsCalendar(access) ? editBranches : []} locale={locale} formLabels={formLabels} />}

      {tab === "agenda" && <ChurchDays activities={activities.filter((row) => row.status !== "cancelled" && row.starts_on <= addDays(today, 20) && row.ends_on >= today)} locale={locale} />}
      {tab === "agenda" && agenda.calendars.map((calendar) => <CalendarPanel key={calendar.ownerId} calendar={calendar} locale={locale} timeZone={church.timeZone} today={today} formLabels={formLabels} />)}

      {tab === "agenda" && ownCalendar && <SharePanel entries={ownCalendar.entries} shares={agenda.shares} accounts={agenda.accounts} me={access.userId ?? null} church={church} locale={locale} today={today} formLabels={formLabels} />}

      {canDraft && tab === "preaching" && <StudySection />}

      {planning && tab === "preaching" && (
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

      {planning && tab === "programme" && (orgManager || planning.plans.length > 0) && (
        <details className="rounded-[24px] border border-neutral-200 bg-neutral-0 p-4 md:p-6">
          <summary className="flex min-h-11 cursor-pointer items-center text-body font-semibold text-neutral-900">{t("year.folded")}</summary>
          <div className="mt-4 flex flex-col gap-6">
          {planning.plans.map((plan) => (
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
          {orgManager && (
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
          </div>
        </details>
      )}

      {planning && tab === "preaching" && (orgManager || planning.invitations.length > 0) && (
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

      {canDraft && tab === "preaching" && (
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

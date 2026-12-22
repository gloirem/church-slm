import { getTranslations } from "next-intl/server";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import {
  addBudgetLine, addProgrammeItem, addTask, addTeamMember, cancelPlan, cancelRegistration, closePlan, decidePlan, recordPayment, registerByStaff,
  removeBudgetLine, removeProgrammeItem, removeTeamMember, requestBooking, savePlan, submitPlan, undoCheckIn,
} from "./actions";
import { DoorDesk, type DoorLabels } from "./door-desk";
import { saveSiteInfo } from "./poster-actions";
import { PosterFields } from "./poster-fields";
import { getPosterLabels } from "./poster-labels";
import { amountDue, byCurrency, CURRENCIES, eventTitle, KINDS, METHODS, MODES, TASK_CATEGORIES } from "./model";
import type { loadPlan } from "./queries";
import { localParts, money, moneyList, PLAN_TONE, when } from "./views";

type Data = NonNullable<Awaited<ReturnType<typeof loadPlan>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
type T = Awaited<ReturnType<typeof getTranslations<"events">>>;
export interface PlanView {
  access: MembersAccess;
  data: Data;
  locale: Locale;
  timeZone: string;
  formLabels: Labels;
  query: Record<string, string | string[] | undefined>;
  path: string;
}

const editable = (status: string) => status === "draft" || status === "returned";
const live = (status: string) => !["cancelled", "closed"].includes(status);

function PersonSearch({ t, path, tab, value }: { t: T; path: string; tab: string; value: string }) {
  return (
    <form method="get" action={path} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value={tab} />
      <Input id={`ev-pq-${tab}`} name="pq" label={t("people.find")} defaultValue={value} />
      <button type="submit" className="min-h-11 rounded-md border border-neutral-400 px-3 py-2.5 text-body-sm font-medium">{t("search")}</button>
    </form>
  );
}

/** Head of the workspace: status line, and the next step for this person. */
export async function PlanHeader({ data, locale, timeZone, formLabels }: PlanView) {
  const t = await getTranslations("events");
  const { plan, event, can } = data;
  if (!event) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-700">
        <Badge tone={PLAN_TONE[plan.status]}>{t(`status.${plan.status}`)}</Badge>
        <span>{[when(event.starts_at, locale, timeZone), event.venue, t(`kinds.${plan.kind}`), event.branch_id === null ? t("churchWide") : null, data.ministryName,
          event.is_public ? t("public") : t("private")].filter(Boolean).join(" · ")}</span>
        {event.is_public && event.status === "published" && <Link href={`/events/${event.slug}`} className="text-link">{t("plan.onWebsite")}</Link>}
      </div>
      {plan.status === "returned" && plan.return_reason && <Notice tone="error" title={t("plan.returned")}>{plan.return_reason}</Notice>}
      {plan.status === "submitted" && !can.approve && <Notice tone="pending">{t("plan.waiting")}</Notice>}
      {plan.status === "submitted" && can.approve && (
        <Panel title={t("plan.decision")} description={t("plan.decisionBody")}>
          <ActionForm action={decidePlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("plan.record")} connected>
            <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
              <Select id="ev-decision" name="decision" label={t("plan.decisionField")} defaultValue="approved">
                <option value="approved">{t("plan.approve")}</option>
                <option value="returned">{t("plan.return")}</option>
              </Select>
              <Input id="ev-reason" name="reason" label={t("plan.reason")} maxLength={500} />
            </div>
          </ActionForm>
        </Panel>
      )}
      {plan.status === "approved" && plan.decided_by_name && <p className="text-caption text-neutral-600">{t("plan.approvedBy", { name: plan.decided_by_name, when: when(plan.decided_at, locale, timeZone) })}</p>}
      {plan.status === "closed" && plan.summary && <Notice tone="info" title={t("plan.summaryTitle")}>{plan.summary}</Notice>}
      <div className="flex flex-wrap gap-3">
        {can.manage && editable(plan.status) && (
          <ActionForm action={submitPlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("plan.submit")} connected confirm={t("plan.submitConfirm")} />
        )}
        {(can.manage || can.approve) && live(plan.status) && (
          <ActionForm action={cancelPlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("plan.cancel")} variant="ghost" connected confirm={t("plan.cancelConfirm")} />
        )}
      </div>
    </div>
  );
}

export async function PlanTabView({ access, data, locale, timeZone, formLabels }: PlanView) {
  const t = await getTranslations("events");
  const { plan, event, can, summary } = data;
  if (!event) return null;
  const n = (value: number) => formatNumber(value, locale);
  const start = localParts(event.starts_at, timeZone);
  const end = localParts(event.ends_at, timeZone);
  const opens = localParts(plan.registration_opens_at, timeZone);
  const closes = localParts(plan.registration_closes_at, timeZone);
  const canEdit = can.manage && editable(plan.status);
  const webLocked = event.status !== "draft";
  const started = new Date(event.starts_at) <= new Date();
  return (
    <>
      {summary && (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label={t("kpi.places")} value={summary.capacity ? `${n(summary.taken)} / ${n(summary.capacity)}` : n(summary.taken)} />
          <Kpi label={t("kpi.waitlist")} value={n(summary.waitlisted)} />
          <Kpi label={t("kpi.checkedInHere")} value={n(summary.checked_in_people)} />
          <Kpi label={t("kpi.fees")} value={moneyList(summary.fees_received, locale)} />
        </dl>
      )}
      <Panel title={t("plan.details")} description={canEdit ? (webLocked ? t("plan.webLocked") : t("plan.detailsBody")) : t("plan.frozen")}>
        <ActionForm action={savePlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("save")} connected allowed={canEdit}>
          <input type="hidden" name="time_zone" value={timeZone} />
          <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
            <Input id="ev-title_fr" name="title_fr" label={t("fields.titleFr")} defaultValue={(event.title as Record<string, string> | null)?.fr ?? ""} disabled={webLocked || !canEdit} maxLength={160} />
            <Input id="ev-title_en" name="title_en" label={t("fields.titleEn")} defaultValue={(event.title as Record<string, string> | null)?.en ?? ""} disabled={webLocked || !canEdit} maxLength={160} optionalLabel={t("optional")} />
            <Input id="ev-venue" name="venue" label={t("fields.venue")} defaultValue={event.venue ?? ""} disabled={webLocked || !canEdit} maxLength={200} optionalLabel={t("optional")} />
            <Select id="ev-kind" name="kind" label={t("fields.kind")} defaultValue={plan.kind}>
              {KINDS.map((kind) => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}
            </Select>
            <Input id="ev-start_date" name="start_date" type="date" label={t("fields.startDate")} defaultValue={start.date} disabled={webLocked || !canEdit} />
            <Input id="ev-start_time" name="start_time" type="time" label={t("fields.startTime")} defaultValue={start.time} disabled={webLocked || !canEdit} />
            <Input id="ev-end_date" name="end_date" type="date" label={t("fields.endDate")} defaultValue={end.date} disabled={webLocked || !canEdit} optionalLabel={t("optional")} />
            <Input id="ev-end_time" name="end_time" type="time" label={t("fields.endTime")} defaultValue={end.time} disabled={webLocked || !canEdit} optionalLabel={t("optional")} />
            <Input id="ev-organiser_name" name="organiser_name" label={t("fields.organiser")} defaultValue={plan.organiser_name ?? ""} maxLength={120} optionalLabel={t("optional")} />
            <Input id="ev-expected" name="expected" type="number" min={0} label={t("fields.expected")} defaultValue={plan.expected_attendance ?? ""} optionalLabel={t("optional")} />
          </fieldset>
          <fieldset disabled={!canEdit} className="flex flex-col gap-4 rounded-lg border border-neutral-200 p-4">
            <legend className="px-1 text-body-sm font-semibold text-neutral-900">{t("plan.registration")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select id="ev-mode" name="mode" label={t("fields.mode")} defaultValue={plan.registration_mode}>
                {MODES.map((mode) => <option key={mode} value={mode}>{t(`modes.${mode}`)}</option>)}
              </Select>
              <Input id="ev-capacity" name="capacity" type="number" min={1} label={t("fields.capacity")} defaultValue={plan.capacity ?? event.capacity ?? ""} optionalLabel={t("optional")} />
              <Input id="ev-opens_date" name="opens_date" type="date" label={t("fields.opens")} defaultValue={opens.date} optionalLabel={t("optional")} />
              <Input id="ev-opens_time" name="opens_time" type="time" label={t("fields.atTime")} defaultValue={opens.time} optionalLabel={t("optional")} />
              <Input id="ev-closes_date" name="closes_date" type="date" label={t("fields.closes")} defaultValue={closes.date} optionalLabel={t("optional")} />
              <Input id="ev-closes_time" name="closes_time" type="time" label={t("fields.atTime")} defaultValue={closes.time} optionalLabel={t("optional")} />
              <Input id="ev-fee" name="fee" inputMode="decimal" label={t("fields.fee")} helper={t("fields.feeHelp")} defaultValue={Number(plan.fee_amount) ? String(plan.fee_amount) : ""} optionalLabel={t("optional")} />
              <Select id="ev-currency" name="currency" label={t("fields.currency")} defaultValue={plan.fee_currency}>
                {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
              </Select>
              <Input id="ev-max_guests" name="max_guests" type="number" min={0} max={10} label={t("fields.maxGuests")} defaultValue={plan.max_guests} />
            </div>
            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="waitlist" defaultChecked={plan.waitlist} className="size-4" />{t("fields.waitlist")}</label>
            <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="is_public" defaultChecked={event.is_public} disabled={webLocked} className="size-4" />{t("fields.isPublic")}</label>
            {webLocked && <input type="hidden" name="is_public" value={event.is_public ? "on" : ""} />}
            <p className="text-caption text-neutral-600">{t("plan.registrationRules")}</p>
          </fieldset>
        </ActionForm>
      </Panel>
      {can.manage && (await PosterPanel({ eventId: event.id, access, formLabels }))}
      {can.manage && plan.status === "approved" && started && (
        <Panel title={t("plan.close")} description={t("plan.closeBody")}>
          <ActionForm action={closePlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("plan.closeSubmit")} connected confirm={t("plan.closeConfirm")}>
            <Textarea id="ev-summary" name="summary" label={t("plan.summary")} maxLength={3000} rows={4} optionalLabel={t("optional")} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}

export async function ProgrammeView({ data, locale, timeZone, formLabels }: PlanView) {
  const t = await getTranslations("events");
  const { plan, can } = data;
  const day = localParts(data.event?.starts_at ?? null, timeZone).date;
  return (
    <Panel title={t("programme.title")} description={t("programme.body")}>
      {data.programme.length === 0 ? <p className="text-body-sm text-neutral-600">{t("programme.none")}</p> : (
        <ol className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.programme.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-medium">{item.starts_at ? `${new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone }).format(new Date(item.starts_at))} · ` : ""}{item.title}</span>
                <span className="block text-caption text-neutral-600">{[item.speaker, item.note].filter(Boolean).join(" · ")}</span>
              </span>
              {can.manage && live(plan.status) && <ActionForm action={removeProgrammeItem.bind(null, item.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" icon="trash" iconOnly connected />}
            </li>
          ))}
        </ol>
      )}
      {can.manage && live(plan.status) && (
        <ActionForm action={addProgrammeItem.bind(null, plan.id)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
          <input type="hidden" name="time_zone" value={timeZone} />
          <div className="grid gap-4 sm:grid-cols-[10rem_8rem_1fr]">
            <Input id="ev-p-date" name="date" type="date" label={t("fields.date")} defaultValue={day} />
            <Input id="ev-p-time" name="time" type="time" label={t("fields.time")} />
            <Input id="ev-p-title" name="title" label={t("programme.item")} maxLength={160} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="ev-p-speaker" name="speaker" label={t("programme.speaker")} maxLength={120} optionalLabel={t("optional")} />
            <Input id="ev-p-note" name="note" label={t("programme.note")} maxLength={300} optionalLabel={t("optional")} />
          </div>
        </ActionForm>
      )}
    </Panel>
  );
}

export async function TeamView({ data, formLabels, query, path }: PlanView) {
  const t = await getTranslations("events");
  const { plan, can } = data;
  const pq = typeof query.pq === "string" ? query.pq : "";
  return (
    <Panel title={t("team.title")} description={t("team.body")}>
      {data.team.length === 0 ? <p className="text-body-sm text-neutral-600">{t("team.none")}</p> : (
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {data.team.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className="font-medium">{member.name}</span><span className="block text-caption text-neutral-600">{member.role}</span></span>
              <span className="flex items-center gap-2">
                <Badge tone={PLAN_TONE[member.status]}>{t(`team.status.${member.status}`)}</Badge>
                {can.manage && live(plan.status) && <ActionForm action={removeTeamMember.bind(null, member.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" icon="trash" iconOnly connected />}
              </span>
            </li>
          ))}
        </ul>
      )}
      {can.manage && live(plan.status) && (
        <div className="flex flex-col gap-3 border-t border-neutral-200 pt-4">
          <PersonSearch t={t} path={path} tab="team" value={pq} />
          {pq.length >= 2 && data.persons.length === 0 && <p className="text-body-sm text-neutral-600">{t("people.none")}</p>}
          {data.persons.length > 0 && (
            <ActionForm action={addTeamMember.bind(null, plan.id)} labels={formLabels} submitLabel={t("team.add")} variant="secondary" connected>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select id="ev-team-person" name="person_id" label={t("team.person")}>
                  {data.persons.map((person) => <option key={person.id} value={person.id}>{person.first_name} {person.last_name}</option>)}
                </Select>
                <Input id="ev-team-role" name="role" label={t("team.role")} helper={t("team.roleHelp")} maxLength={80} required />
              </div>
            </ActionForm>
          )}
        </div>
      )}
    </Panel>
  );
}

export async function BudgetView({ data, locale, formLabels }: PlanView) {
  const t = await getTranslations("events");
  const { plan, can, summary } = data;
  const canEdit = can.manage && editable(plan.status);
  const totals = (direction: "in" | "out") => moneyList(byCurrency(summary?.budget ?? {}, direction), locale);
  const actual = (direction: "in" | "out") => moneyList(byCurrency(summary?.actual ?? {}, direction), locale);
  return (
    <>
      <Panel title={t("budget.title")} description={canEdit ? t("budget.body") : t("budget.fixed")}>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label={t("budget.plannedCosts")} value={totals("out")} />
          <Kpi label={t("budget.plannedIncome")} value={totals("in")} />
          <Kpi label={t("budget.actualCosts")} value={actual("out")} />
          <Kpi label={t("budget.actualIncome")} value={actual("in")} />
        </dl>
        {plan.fin_project_id ? <p className="text-caption text-neutral-600">{t("budget.project")}</p> : <p className="text-caption text-neutral-600">{t("budget.noProject")}</p>}
        {data.budget.length === 0 ? <p className="text-body-sm text-neutral-600">{t("budget.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.budget.map((line) => (
              <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{line.label} <span className="text-caption text-neutral-600">· {t(`budget.${line.direction}`)}</span></span>
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{money(Number(line.amount), line.currency, locale)}</span>
                  {canEdit && <ActionForm action={removeBudgetLine.bind(null, line.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" icon="trash" iconOnly connected />}
                </span>
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={addBudgetLine.bind(null, plan.id)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-[10rem_1fr_9rem_7rem]">
              <Select id="ev-b-direction" name="direction" label={t("budget.direction")} defaultValue="out">
                <option value="out">{t("budget.out")}</option>
                <option value="in">{t("budget.in")}</option>
              </Select>
              <Input id="ev-b-label" name="label" label={t("budget.label")} maxLength={160} required />
              <Input id="ev-b-amount" name="amount" inputMode="decimal" label={t("budget.amount")} required />
              <Select id="ev-b-currency" name="currency" label={t("fields.currency")} defaultValue="USD">
                {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
              </Select>
            </div>
          </ActionForm>
        )}
      </Panel>
      <p className="text-caption text-neutral-600">{t("budget.spending")}</p>
    </>
  );
}

export async function RegistrationsView({ data, locale, timeZone, formLabels, query, path }: PlanView) {
  const t = await getTranslations("events");
  const { plan, can } = data;
  const q = typeof query.q === "string" ? query.q : "";
  const pq = typeof query.pq === "string" ? query.pq : "";
  const fee = Number(plan.fee_amount);
  const paidBy = (id: string) => data.payments.filter((row) => row.registration_id === id && row.fin_status !== "rejected" && row.currency === plan.fee_currency).reduce((sum, row) => sum + Number(row.amount), 0);
  const today = localParts(new Date().toISOString(), timeZone).date;
  const active = data.registrations.filter((row) => row.status !== "cancelled");
  const cancelled = data.registrations.filter((row) => row.status === "cancelled");
  return (
    <>
      {can.manage && plan.status === "approved" && (
        <Panel title={t("registrations.add")} description={t("registrations.addBody")}>
          <PersonSearch t={t} path={path} tab="registrations" value={pq} />
          <ActionForm action={registerByStaff.bind(null, plan.id)} labels={formLabels} submitLabel={t("registrations.register")} variant="secondary" connected resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-2">
              {data.persons.length > 0 ? (
                <Select id="ev-r-person" name="person_id" label={t("registrations.member")} defaultValue="">
                  <option value="">{t("registrations.notMember")}</option>
                  {data.persons.map((person) => <option key={person.id} value={person.id}>{person.first_name} {person.last_name}</option>)}
                </Select>
              ) : <input type="hidden" name="person_id" value="" />}
              <Input id="ev-r-guests" name="guests" type="number" min={0} max={plan.max_guests} defaultValue={0} label={t("fields.guests")} />
              <Input id="ev-r-first" name="first_name" label={t("fields.firstName")} maxLength={80} optionalLabel={data.persons.length ? t("registrations.ifNotMember") : undefined} />
              <Input id="ev-r-last" name="last_name" label={t("fields.lastName")} maxLength={80} optionalLabel={data.persons.length ? t("registrations.ifNotMember") : undefined} />
              <Input id="ev-r-phone" name="phone" type="tel" label={t("fields.phone")} maxLength={40} optionalLabel={t("optional")} />
              <Input id="ev-r-email" name="email" type="email" label={t("fields.email")} maxLength={200} optionalLabel={t("optional")} />
            </div>
          </ActionForm>
        </Panel>
      )}
      <Panel title={t("registrations.title", { count: active.length })} description={fee > 0 ? t("registrations.feeLine", { fee: money(fee, plan.fee_currency, locale) }) : undefined}>
        <form method="get" action={path} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="registrations" />
          <Input id="ev-r-q" name="q" label={t("registrations.search")} defaultValue={q} />
          <button type="submit" className="min-h-11 rounded-md border border-neutral-400 px-3 py-2.5 text-body-sm font-medium">{t("search")}</button>
        </form>
        {active.length === 0 ? <p className="text-body-sm text-neutral-600">{t("registrations.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {active.map((row) => {
              const due = amountDue(fee, row.guests, paidBy(row.id));
              const payments = data.payments.filter((payment) => payment.registration_id === row.id);
              return (
                <li key={row.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="font-medium">{row.first_name} {row.last_name}</span>
                      <span className="block text-caption text-neutral-600">
                        {[t(`sources.${row.source}`), row.guests ? t("guests", { count: row.guests }) : null, row.phone, row.email, <span key="code" className="font-mono">{row.ticket_code}</span>]
                          .filter(Boolean).flatMap((item, index) => (index ? [" · ", item] : [item]))}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      {row.checked_in_at ? <Badge tone="success">{t("registrations.checkedIn")}</Badge> : <Badge tone={PLAN_TONE[row.status]}>{t(`registrationStatus.${row.status}`)}</Badge>}
                      {fee > 0 && row.status === "registered" && <Badge tone={due > 0 ? "warning" : "success"}>{due > 0 ? t("registrations.due", { amount: money(due, plan.fee_currency, locale) }) : t("registrations.paid")}</Badge>}
                    </span>
                  </div>
                  {payments.length > 0 && (
                    <ul className="text-caption text-neutral-600">
                      {payments.map((payment) => (
                        <li key={payment.id}>{payment.receipt_number} · {money(Number(payment.amount), payment.currency, locale)} · {t(`methods.${payment.method}`)} · {payment.received_on} · {t(`finStatus.${payment.fin_status}`)}</li>
                      ))}
                    </ul>
                  )}
                  {can.manage && (
                    <div className="flex flex-wrap items-end gap-3">
                      {fee > 0 && due > 0 && row.status === "registered" && live(plan.status) && (
                        <details className="w-full sm:w-auto">
                          <summary className="cursor-pointer text-body-sm font-medium text-link">{t("registrations.recordPayment")}</summary>
                          <ActionForm action={recordPayment.bind(null, row.id)} labels={formLabels} submitLabel={t("registrations.savePayment")} connected className="mt-3">
                            <div className="grid gap-3 sm:grid-cols-[8rem_6rem_10rem_10rem_1fr]">
                              <Input id={`ev-pay-amount-${row.id}`} name="amount" inputMode="decimal" label={t("budget.amount")} defaultValue={String(due)} required />
                              <Select id={`ev-pay-currency-${row.id}`} name="currency" label={t("fields.currency")} defaultValue={plan.fee_currency}>
                                {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                              </Select>
                              <Input id={`ev-pay-date-${row.id}`} name="received_on" type="date" label={t("registrations.receivedOn")} defaultValue={today} max={today} required />
                              <Select id={`ev-pay-method-${row.id}`} name="method" label={t("registrations.method")} defaultValue="cash">
                                {METHODS.map((method) => <option key={method} value={method}>{t(`methods.${method}`)}</option>)}
                              </Select>
                              <Input id={`ev-pay-ref-${row.id}`} name="reference" label={t("registrations.reference")} maxLength={120} optionalLabel={t("optional")} />
                            </div>
                          </ActionForm>
                        </details>
                      )}
                      {row.checked_in_at
                        ? live(plan.status) && <ActionForm action={undoCheckIn.bind(null, row.id)} labels={formLabels} submitLabel={t("registrations.undoCheckIn")} variant="ghost" connected confirm={t("registrations.undoConfirm")} />
                        : live(plan.status) && <ActionForm action={cancelRegistration.bind(null, row.id)} labels={formLabels} submitLabel={t("registrations.cancel")} variant="ghost" connected confirm={t("registrations.cancelConfirm")} />}
                    </div>
                  )}
                  {row.checked_in_at && <p className="text-caption text-neutral-600">{t("registrations.checkedInAt", { when: when(row.checked_in_at, locale, timeZone), name: row.checked_in_by_name ?? "—" })}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {cancelled.length > 0 && (
        <details className="rounded-lg border border-neutral-200 bg-neutral-0 p-4 text-body-sm">
          <summary className="cursor-pointer font-medium">{t("registrations.cancelled", { count: cancelled.length })}</summary>
          <ul className="mt-2 flex flex-col gap-1 text-neutral-700">
            {cancelled.map((row) => <li key={row.id}>{row.first_name} {row.last_name} · {t(`sources.${row.source}`)}</li>)}
          </ul>
        </details>
      )}
    </>
  );
}

export async function DoorView({ data, locale }: PlanView) {
  const t = await getTranslations("events");
  const { plan, can, summary } = data;
  if (!can.checkIn) return <Notice tone="info">{t("door.notAllowed")}</Notice>;
  if (plan.status !== "approved") return <Notice tone="info">{t("door.notOpen")}</Notice>;
  const labels: DoorLabels = {
    scan: t("door.scan"), stopScan: t("door.stopScan"), noCamera: t("door.noCamera"), code: t("door.code"), check: t("door.check"), busy: t("door.busy"),
    search: t("door.search"), tick: t("door.tick"), ticked: t("door.ticked"), guests: t.raw("guestsRaw") as string, due: t.raw("door.due") as string, empty: t("door.empty"),
    result: {
      checked_in: t("door.result.checked_in"), already: t("door.result.already"), not_found: t("door.result.not_found"), not_open: t("door.result.not_open"),
      waitlisted: t("door.result.waitlisted"), cancelled: t("door.result.cancelled"), error: t("door.result.error"),
    },
  };
  const people = data.registrations.filter((row) => row.status === "registered").map((row) => ({
    id: row.id, name: `${row.first_name} ${row.last_name}`, ticket: row.ticket_code, guests: row.guests, checkedIn: !!row.checked_in_at,
  }));
  return (
    <Panel title={t("door.title")} description={summary ? t("door.count", { people: summary.checked_in_people, capacity: summary.capacity ?? summary.taken }) : undefined}>
      <DoorDesk planId={plan.id} labels={labels} people={people} locale={locale} />
    </Panel>
  );
}

export async function LogisticsView({ data, locale, timeZone, formLabels, query, path }: PlanView) {
  const t = await getTranslations("events");
  const { plan, can } = data;
  const day = localParts(data.event?.starts_at ?? null, timeZone).date;
  const pq = typeof query.pq === "string" ? query.pq : "";
  const resourceName = new Map(data.resources.map((row) => [row.id, row.name]));
  const branchResources = data.resources.filter((row) => row.branch_id === plan.branch_id);
  return (
    <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
      <Panel title={t("logistics.rooms")} description={t("logistics.roomsBody")}>
        {data.bookings.length === 0 ? <p className="text-body-sm text-neutral-600">{t("logistics.noRooms")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.bookings.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{resourceName.get(row.resource_id) ?? "—"}</span>
                  <span className="block text-caption text-neutral-600">{when(row.starts_at, locale, timeZone)} – {new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone }).format(new Date(row.ends_at))}{row.decision_note ? ` · ${row.decision_note}` : ""}</span></span>
                <Badge tone={PLAN_TONE[row.status]}>{t(`logistics.booking.${row.status}`)}</Badge>
              </li>
            ))}
          </ul>
        )}
        {can.manage && live(plan.status) && (branchResources.length === 0 ? <p className="text-caption text-neutral-600">{t("logistics.noResources")}</p> : (
          <ActionForm action={requestBooking.bind(null, plan.id)} labels={formLabels} submitLabel={t("logistics.request")} variant="secondary" connected resetOnSuccess>
            <input type="hidden" name="time_zone" value={timeZone} />
            <Select id="ev-l-resource" name="resource_id" label={t("logistics.resource")}>
              {branchResources.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
            </Select>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input id="ev-l-date" name="date" type="date" label={t("fields.date")} defaultValue={day} required />
              <Input id="ev-l-from" name="from" type="time" label={t("logistics.from")} required />
              <Input id="ev-l-to" name="to" type="time" label={t("logistics.to")} required />
            </div>
          </ActionForm>
        ))}
      </Panel>
      <Panel title={t("logistics.tasks")} description={t("logistics.tasksBody")}>
        {data.tasks.length === 0 ? <p className="text-body-sm text-neutral-600">{t("logistics.noTasks")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.tasks.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{row.title}</span>
                  <span className="block text-caption text-neutral-600">{[t(`logistics.category.${row.category}`), row.person, row.due_on].filter(Boolean).join(" · ")}</span></span>
                <Badge tone={PLAN_TONE[row.status]}>{t(`logistics.task.${row.status}`)}</Badge>
              </li>
            ))}
          </ul>
        )}
        {can.manage && live(plan.status) && (
          <div className="flex flex-col gap-3 border-t border-neutral-200 pt-4">
            <PersonSearch t={t} path={path} tab="logistics" value={pq} />
            <ActionForm action={addTask.bind(null, plan.id)} labels={formLabels} submitLabel={t("logistics.addTask")} variant="secondary" connected resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input id="ev-t-title" name="title" label={t("logistics.taskTitle")} maxLength={160} required />
                <Select id="ev-t-category" name="category" label={t("logistics.categoryLabel")} defaultValue="logistics">
                  {TASK_CATEGORIES.map((category) => <option key={category} value={category}>{t(`logistics.category.${category}`)}</option>)}
                </Select>
                <Select id="ev-t-person" name="person_id" label={t("logistics.assignee")} defaultValue="" optionalLabel={t("optional")}>
                  <option value="">{t("logistics.nobody")}</option>
                  {data.persons.map((person) => <option key={person.id} value={person.id}>{person.first_name} {person.last_name}</option>)}
                </Select>
                <Input id="ev-t-due" name="due_on" type="date" label={t("logistics.due")} defaultValue={day} optionalLabel={t("optional")} />
              </div>
            </ActionForm>
          </div>
        )}
      </Panel>
    </div>
  );
}

export async function ResultsView({ data, locale }: PlanView) {
  const t = await getTranslations("events");
  const { summary } = data;
  if (!summary) return <Notice tone="info">{t("results.none")}</Notice>;
  const n = (value: number) => formatNumber(value, locale);
  const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(5 - rating);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("results.registered")} value={n(summary.registrations)} note={summary.cancelled ? t("results.cancelled", { count: summary.cancelled }) : undefined} />
        <Kpi label={t("results.came")} value={n(summary.checked_in_people)} note={t("results.tickets", { count: summary.checked_in })} />
        <Kpi label={t("results.attendance")} value={n(summary.session_attendance)} />
        <Kpi label={t("results.rating")} value={summary.rating !== null ? `${formatNumber(Number(summary.rating), locale, 1)} / 5` : "—"} note={t("results.ratings", { count: summary.ratings })} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("results.bySource")}>
          <HBars format={n} rows={(["member", "public", "staff"] as const).map((source) => ({ label: t(`sources.${source}`), value: summary.by_source[source] ?? 0 }))} />
        </Panel>
        <Panel title={t("results.comments")}>
          {data.feedback.length === 0 ? <p className="text-body-sm text-neutral-600">{t("results.noComments")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.feedback.map((row) => (
                <li key={row.id} className="py-2">
                  <span className="text-warning-ink" aria-label={t("results.stars", { count: row.rating })}>{stars(row.rating)}</span>
                  {row.comment && <p className="whitespace-pre-line text-neutral-700">{row.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {eventTitle(data.event?.title, locale) && <p className="text-caption text-neutral-600">{t("results.privacy")}</p>}
    </>
  );
}

/** The poster and the details shown on the church's website, with "Remplir depuis l'affiche". */
async function PosterPanel({ eventId, access, formLabels }: { eventId: string; access: MembersAccess; formLabels: Labels }) {
  const t = await getTranslations("events.poster");
  const info = access.supabase
    ? (await access.supabase.from("event_site_info").select("poster, theme, speakers, verse, verse_ref, schedule, invitation").eq("event_id", eventId).maybeSingle()).data
    : null;
  return (
    <Panel title={t("panel")} description={t("panelBody")}>
      <ActionForm action={saveSiteInfo.bind(null, eventId)} labels={formLabels} submitLabel={t("save")} connected={access.connected}>
        <PosterFields labels={await getPosterLabels()} values={info ?? {}} canRead />
      </ActionForm>
    </Panel>
  );
}

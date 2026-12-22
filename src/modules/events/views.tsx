import { getTranslations } from "next-intl/server";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatNumber, type CurrencyCode } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { getPosterLabels } from "./poster-labels";
import { PosterFields } from "./poster-fields";
import { createEvent, planExistingEvent, saveEventsSettings } from "./actions";
import { eventTitle, KINDS } from "./model";
import type { EventRow, loadEvents } from "./queries";

type Data = NonNullable<Awaited<ReturnType<typeof loadEvents>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
export interface EventsView {
  access: MembersAccess;
  data: Data;
  locale: Locale;
  timeZone: string;
  formLabels: Labels;
}

export const PLAN_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  draft: "neutral", submitted: "warning", approved: "success", returned: "danger", cancelled: "neutral", closed: "info",
  registered: "success", waitlisted: "warning", pending: "warning", validated: "success", rejected: "danger",
  invited: "warning", accepted: "success", declined: "neutral", requested: "warning", open: "info", done: "success",
};

export function when(value: string | null, locale: Locale, timeZone: string) {
  return value ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value)) : "—";
}

/** A stored instant as the local date and time inputs of the form. */
export function localParts(value: string | null, timeZone: string): { date: string; time: string } {
  if (!value) return { date: "", time: "" };
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(value)).map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function money(amount: number, currency: string, locale: Locale) {
  return formatMoney(Number(amount), (currency === "CDF" ? "CDF" : "USD") as CurrencyCode, locale);
}

export function moneyList(values: Record<string, number>, locale: Locale) {
  const entries = Object.entries(values).filter(([, value]) => Number(value) !== 0);
  return entries.length ? entries.map(([currency, value]) => money(Number(value), currency, locale)).join(" · ") : "—";
}

type Row = Data["rows"][number];

export function EventLine({ row, locale, timeZone, t, branches }: { row: Row; locale: Locale; timeZone: string; t: Awaited<ReturnType<typeof getTranslations<"events">>>; branches: { id: string; name: string }[] }) {
  const event = row.event;
  const title = event ? eventTitle(event.title, locale) : "—";
  const branch = branches.find((item) => item.id === row.plan.branch_id)?.name;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0">
        <Link href={`/app/events/${row.plan.id}`} className="font-medium text-link">{title}</Link>
        <span className="block text-caption text-neutral-600">
          {[event ? when(event.starts_at, locale, timeZone) : null, event?.venue, t(`kinds.${row.plan.kind}`), event?.branch_id === null ? t("churchWide") : branch,
            t(`modes.${row.plan.registration_mode}`)].filter(Boolean).join(" · ")}
        </span>
      </span>
      <Badge tone={PLAN_TONE[row.plan.status]}>{t(`status.${row.plan.status}`)}</Badge>
    </li>
  );
}

export async function OverviewView({ data, locale, timeZone, access }: EventsView) {
  const t = await getTranslations("events");
  const d = data.dashboard;
  if (!d) return <Notice tone="info">{t("overview.none")}</Notice>;
  const n = (value: number) => formatNumber(value, locale);
  const now = new Date().toISOString();
  const upcoming = data.rows.filter((row) => row.event && (row.event.ends_at ?? row.event.starts_at) >= now && !["cancelled", "closed"].includes(row.plan.status)).slice(0, 8);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("kpi.upcoming")} value={n(d.upcoming)} note={d.drafts ? t("kpi.drafts", { count: d.drafts }) : undefined} />
        <Kpi label={t("kpi.waiting")} value={n(d.waiting_approval)} tone={d.waiting_approval ? "warn" : "neutral"} />
        <Kpi label={t("kpi.registered")} value={n(d.registered)} note={d.waitlisted ? t("kpi.waitlisted", { count: d.waitlisted }) : undefined} />
        <Kpi label={t("kpi.checkedIn")} value={n(d.checked_in_90d)} note={d.ratings ? t("kpi.rating", { rating: formatNumber(Number(d.rating ?? 0), locale, 1), count: d.ratings }) : undefined} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Panel title={t("overview.upcoming")} className="xl:col-span-2">
          {upcoming.length === 0 ? <p className="text-body-sm text-neutral-600">{t("events.none")}</p> : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {upcoming.map((row) => <EventLine key={row.plan.id} row={row} locale={locale} timeZone={timeZone} t={t} branches={access.branches} />)}
            </ul>
          )}
        </Panel>
        <Panel title={t("overview.fees")} description={t("overview.feesBody")}>
          <p className="text-heading-sm font-semibold text-neutral-900">{moneyList(d.fees, locale)}</p>
          <HBars format={n} rows={[
            { label: t("overview.registered"), value: d.registered },
            { label: t("overview.waitlisted"), value: d.waitlisted },
            { label: t("overview.checkedIn"), value: d.checked_in_90d },
          ]} />
        </Panel>
      </div>
    </>
  );
}

export async function EventsListView({ data, locale, timeZone, access, formLabels }: EventsView) {
  const t = await getTranslations("events");
  const manageBranches = access.branchesFor("events.manage");
  const leaderBranches = data.ministries.length ? access.branches : [];
  const branches = manageBranches.length ? manageBranches : leaderBranches;
  const churchWide = manageBranches.length > 0 && manageBranches.length === access.branches.length;
  const canCreate = branches.length > 0;
  const groups = {
    active: data.rows.filter((row) => ["draft", "returned", "submitted", "approved"].includes(row.plan.status)),
    past: data.rows.filter((row) => ["cancelled", "closed"].includes(row.plan.status)).reverse(),
  };
  return (
    <>
      {canCreate && (
        <Panel title={t("create.title")} description={t("create.body")}>
          <ActionForm action={createEvent} labels={formLabels} submitLabel={t("create.submit")} connected redirectTo="/app/events/{id}">
            <input type="hidden" name="time_zone" value={timeZone} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input id="ev-title_fr" name="title_fr" label={t("fields.titleFr")} maxLength={160} />
              <Input id="ev-title_en" name="title_en" label={t("fields.titleEn")} maxLength={160} optionalLabel={t("optional")} />
              <Select id="ev-kind" name="kind" label={t("fields.kind")} defaultValue="conference">
                {KINDS.map((kind) => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}
              </Select>
              <Input id="ev-venue" name="venue" label={t("fields.venue")} maxLength={200} optionalLabel={t("optional")} />
              <Input id="ev-start_date" name="start_date" type="date" label={t("fields.startDate")} required />
              <Input id="ev-start_time" name="start_time" type="time" label={t("fields.startTime")} />
              <Input id="ev-end_date" name="end_date" type="date" label={t("fields.endDate")} optionalLabel={t("optional")} />
              <Input id="ev-end_time" name="end_time" type="time" label={t("fields.endTime")} optionalLabel={t("optional")} />
              <Select id="ev-branch_id" name="branch_id" label={t("fields.hostBranch")} defaultValue={branches[0]?.id}>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
              {data.ministries.length > 0 && (
                <Select id="ev-ministry_id" name="ministry_id" label={t("fields.ministry")} defaultValue="" optionalLabel={t("optional")}>
                  <option value="">{t("fields.noMinistry")}</option>
                  {data.ministries.map((ministry) => <option key={ministry.id} value={ministry.id}>{ministry.name}</option>)}
                </Select>
              )}
            </div>
            <PosterFields labels={await getPosterLabels()} canRead />
            <div className="flex flex-col gap-2 text-body-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="is_public" defaultChecked className="size-4" />{t("fields.isPublic")}</label>
              {churchWide && <label className="flex items-center gap-2"><input type="checkbox" name="church_wide" className="size-4" />{t("fields.churchWide")}</label>}
            </div>
          </ActionForm>
        </Panel>
      )}
      <Panel title={t("events.active", { count: groups.active.length })}>
        {groups.active.length === 0 ? <p className="text-body-sm text-neutral-600">{t("events.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {groups.active.map((row) => <EventLine key={row.plan.id} row={row} locale={locale} timeZone={timeZone} t={t} branches={access.branches} />)}
          </ul>
        )}
      </Panel>
      {manageBranches.length > 0 && data.unplanned.length > 0 && (
        <Panel title={t("unplanned.title")} description={t("unplanned.body")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.unplanned.map((event) => (
              <li key={event.id} className="flex flex-wrap items-end justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{eventTitle(event.title, locale)}</span>
                  <span className="block text-caption text-neutral-600">{when(event.starts_at, locale, timeZone)}</span>
                </span>
                <ActionForm action={planExistingEvent} labels={formLabels} submitLabel={t("unplanned.plan")} variant="secondary" connected redirectTo="/app/events/{id}" className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="event_id" value={event.id} />
                  <input type="hidden" name="kind" value="other" />
                  <Select id={`ev-branch-${event.id}`} name="branch_id" label={t("fields.hostBranch")} defaultValue={event.branch_id ?? manageBranches[0]?.id}>
                    {(event.branch_id ? manageBranches.filter((branch) => branch.id === event.branch_id) : manageBranches).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </Select>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {groups.past.length > 0 && (
        <Panel title={t("events.past", { count: groups.past.length })}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {groups.past.slice(0, 30).map((row) => <EventLine key={row.plan.id} row={row} locale={locale} timeZone={timeZone} t={t} branches={access.branches} />)}
          </ul>
        </Panel>
      )}
    </>
  );
}

export async function ApprovalsView({ data, locale, timeZone, access }: EventsView) {
  const t = await getTranslations("events");
  const waiting = data.rows.filter((row) => row.plan.status === "submitted");
  return (
    <Panel title={t("approvals.title", { count: waiting.length })} description={t("approvals.body")}>
      {waiting.length === 0 ? <p className="text-body-sm text-neutral-600">{t("approvals.none")}</p> : (
        <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {waiting.map((row) => <EventLine key={row.plan.id} row={row} locale={locale} timeZone={timeZone} t={t} branches={access.branches} />)}
        </ul>
      )}
    </Panel>
  );
}

export async function SettingsView({ data, access, formLabels }: EventsView) {
  const t = await getTranslations("events");
  const canEdit = access.can("events.manage") && access.branchesFor("events.manage").length === access.branches.length;
  const settings = data.settings;
  return (
    <Panel title={t("settings.title")} description={t("settings.body")}>
      {!canEdit && <p className="text-body-sm text-neutral-600">{t("settings.readOnly")}</p>}
      <ActionForm action={saveEventsSettings} labels={formLabels} submitLabel={t("save")} connected allowed={canEdit}>
        <Select id="ev-finance_account_id" name="finance_account_id" label={t("settings.account")} helper={t("settings.accountHelp")} defaultValue={settings?.finance_account_id ?? ""} disabled={!canEdit}>
          <option value="">{t("settings.noAccount")}</option>
          {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </Select>
        {data.accounts.length === 0 && <p className="text-caption text-neutral-600">{t("settings.noAccounts")}</p>}
        <label className="flex items-center gap-2 text-body-sm">
          <input type="checkbox" name="public_registration" defaultChecked={settings?.public_registration ?? true} disabled={!canEdit} className="size-4" />
          {t("settings.public")}
        </label>
      </ActionForm>
    </Panel>
  );
}

export type { EventRow };

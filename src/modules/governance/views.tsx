import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { AreaLines, BarPairs, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatNumber, formatShortDate, formatTime } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { actOnRequest, recordRequest, revokeRole, revokeRoleInvitation } from "./actions";
import { ExportButton, InviteRoleForm } from "./client";
import {
  AUDIT_AREAS, daysLeft, DP_CHANNELS, DP_KINDS, DP_OPEN, DP_TONE, dpActions, HIDDEN_AREAS, PERIODS, readFigure, roleName,
  type AuditArea, type Figure, type Period,
} from "./model";
import type { loadAccess, loadAudit, loadPrivacy } from "./queries";

type Labels = Parameters<typeof ActionForm>[0]["labels"];
type T = Awaited<ReturnType<typeof getTranslations<"governance">>>;
type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);

export interface GovContext {
  access: MembersAccess;
  locale: Locale;
  timeZone: string;
  today: string;
  formLabels: Labels;
}

function fig(value: Figure, locale: Locale): string | null {
  if (value === "<5") return "< 5";
  if (value === null) return null;
  return formatNumber(value, locale);
}

const tabHref = (tab: string, extra: Record<string, string | null | undefined> = {}) => {
  const params = new URLSearchParams({ tab });
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  return `/app/governance?${params.toString()}`;
};

// Overview --------------------------------------------------------------------------------------------

const BLOCKS = ["people", "attendance", "reading", "care", "academy", "ministries", "social", "evangelism", "events", "communications", "hr", "finance"] as const;

export async function OverviewView({ context, data, period, branchId }: { context: GovContext; data: Json; period: Period; branchId: string | null }) {
  const t = await getTranslations("governance");
  const { locale } = context;
  const n = (value: unknown) => fig(readFigure(value), locale);
  const branches = list(data.branches) as unknown as { id: string; name: string }[];
  const shown = BLOCKS.filter((block) => block in data);
  const attention = list(data.attention);
  const people = obj(data.people);
  const attendance = obj(data.attendance);
  const reading = obj(data.reading);
  const care = obj(data.care);
  const academy = obj(data.academy);
  const ministries = obj(data.ministries);
  const social = obj(data.social);
  const evangelism = obj(data.evangelism);
  const events = obj(data.events);
  const comms = obj(data.communications);
  const hr = obj(data.hr);
  const finance = obj(data.finance);
  const usd = (value: unknown) => new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(value ?? 0));
  const month = (value: unknown, index: number) => {
    const [y, m] = String(value).split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, 1));
    return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", { month: "short", ...(index === 0 || m === 1 ? { year: "2-digit" } : {}), timeZone: "UTC" }).format(date);
  };
  const months = list(attendance.months);
  const finMonths = list(finance.months);
  const sensitive = "care" in data || "social" in data || "hr" in data;

  return (
    <>
      <form method="get" action="" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value="overview" />
        <div className="w-full sm:w-48">
          <Select id="gov_period" name="period" label={t("filters.period")} defaultValue={period}>
            {PERIODS.map((value) => (
              <option key={value} value={value}>
                {t(`periods.${value}`)}
              </option>
            ))}
          </Select>
        </div>
        {branches.length > 1 && (
          <div className="w-full sm:w-56">
            <Select id="gov_branch" name="branch" label={t("filters.church")} defaultValue={branchId ?? ""}>
              <option value="">{t("filters.allChurches")}</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <button type="submit" className={buttonClasses("secondary")}>
          {t("filters.show")}
        </button>
      </form>

      {shown.length === 0 ? (
        <Notice tone="info" title={t("overview.nothingTitle")}>
          {t("overview.nothingBody")}
        </Notice>
      ) : (
        <>
          <Panel title={t("attention.title")} description={t("attention.description")}>
            {attention.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("attention.none")}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {attention.map((item) => (
                  <li key={String(item.key)}>
                    <Link href={String(item.href)} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-neutral-200 px-4 py-3 text-body-sm hover:border-neutral-400">
                      <span className="text-neutral-900">
                        {t(`attention.${String(item.key)}` as "attention.entries")}
                        {Number(item.overdue ?? 0) > 0 && <span className="block text-caption text-danger-ink">{t("attention.overdue", { count: Number(item.overdue) })}</span>}
                      </span>
                      <span className="text-h3 font-semibold text-neutral-900 tabular-nums">{n(item.count)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            {"people" in data && (
              <Block title={t("blocks.people")}>
                <Kpi label={t("people.members")} value={n(people.members)} note={Number(people.members_new) ? t("people.new", { count: Number(people.members_new) }) : undefined} tone="good" />
                <Kpi label={t("people.visitors")} value={n(people.visitors)} />
                <Kpi label={t("people.followupsOpen")} value={n(people.followups_open)} note={Number(people.followups_late) ? t("people.late", { count: Number(people.followups_late) }) : undefined} tone={Number(people.followups_late) ? "warn" : "neutral"} />
                <Kpi label={t("people.baptisms")} value={n(people.baptisms)} />
              </Block>
            )}
            {"attendance" in data && (
              <Panel title={t("blocks.attendance")}>
                <dl className="grid grid-cols-3 gap-3">
                  <Kpi label={t("attendance.average")} value={n(attendance.average)} />
                  <Kpi label={t("attendance.services")} value={n(attendance.services)} />
                  <Kpi label={t("attendance.firstTime")} value={n(attendance.first_time)} />
                </dl>
                {months.some((row) => row.average !== null) ? (
                  <AreaLines
                    label={t("attendance.chart")}
                    labels={months.map((row, index) => month(row.month, index))}
                    series={[
                      { name: t("attendance.average"), values: months.map((row) => Number(row.average ?? 0)) },
                      { name: t("attendance.children"), values: months.map((row) => Number(row.children ?? 0)) },
                    ]}
                    format={(value) => formatNumber(value, locale)}
                  />
                ) : (
                  <p className="text-body-sm text-neutral-600">{t("attendance.none")}</p>
                )}
              </Panel>
            )}
            {"finance" in data && (
              <Panel title={t("blocks.finance")} description={t("finance.note")}>
                <dl className="grid grid-cols-3 gap-3">
                  <Kpi label={t("finance.income")} value={usd(finance.income)} />
                  <Kpi label={t("finance.expense")} value={usd(finance.expense)} />
                  <Kpi label={t("finance.pending")} value={n(finance.pending)} tone={Number(finance.pending) ? "warn" : "neutral"} />
                </dl>
                {finMonths.some((row) => Number(row.income) || Number(row.expense)) ? (
                  <BarPairs
                    label={t("finance.chart")}
                    data={finMonths.map((row, index) => ({ label: month(row.month, index), a: Number(row.income ?? 0), b: Number(row.expense ?? 0) }))}
                    names={[t("finance.income"), t("finance.expense")]}
                    format={(value) => formatNumber(value, locale)}
                  />
                ) : (
                  <p className="text-body-sm text-neutral-600">{t("finance.none")}</p>
                )}
              </Panel>
            )}
            {"care" in data && (
              <Block title={t("blocks.care")}>
                <Kpi label={t("care.prayerOpen")} value={n(care.prayer_open)} />
                <Kpi label={t("care.prayerReceived")} value={n(care.prayer_received)} />
                <Kpi label={t("care.casesOpen")} value={n(care.cases_open)} />
                <Kpi label={t("care.appointments")} value={n(care.appointments)} />
                <Kpi label={t("care.groups")} value={n(care.groups)} />
                <Kpi label={t("care.groupMembers")} value={n(care.group_members)} />
              </Block>
            )}
            {"reading" in data && (
              <Block title={t("blocks.reading")}>
                <Kpi label={t("reading.enrolled")} value={n(reading.enrolled)} />
                <Kpi label={t("reading.active")} value={n(reading.active_30d)} />
                <Kpi label={t("reading.days")} value={n(reading.days_completed)} />
              </Block>
            )}
            {"ministries" in data && (
              <Block title={t("blocks.ministries")}>
                <Kpi label={t("ministries.active")} value={n(ministries.active)} />
                <Kpi label={t("ministries.serving")} value={n(ministries.serving)} />
                <Kpi label={t("ministries.reports")} value={n(ministries.reports)} note={Number(ministries.reports_waiting) ? t("ministries.waiting", { count: Number(ministries.reports_waiting) }) : undefined} tone={Number(ministries.reports_waiting) ? "warn" : "neutral"} />
              </Block>
            )}
            {"academy" in data && (
              <Block title={t("blocks.academy")}>
                <Kpi label={t("academy.students")} value={n(academy.students)} />
                <Kpi label={t("academy.enrolments")} value={n(academy.enrolments)} />
                <Kpi label={t("academy.completed")} value={n(academy.completed)} />
                <Kpi label={t("academy.certificates")} value={n(academy.certificates)} />
              </Block>
            )}
            {"events" in data && (
              <Block title={t("blocks.events")}>
                <Kpi label={t("events.held")} value={n(events.held)} />
                <Kpi label={t("events.upcoming")} value={n(events.upcoming)} />
                <Kpi label={t("events.registrations")} value={n(events.registrations)} />
                <Kpi label={t("events.checkedIn")} value={n(events.checked_in)} />
              </Block>
            )}
            {"evangelism" in data && (
              <Block title={t("blocks.evangelism")} description={t("evangelism.note")}>
                <Kpi label={t("evangelism.campaigns")} value={n(evangelism.campaigns)} />
                <Kpi label={t("evangelism.reached")} value={n(evangelism.people_reached)} />
                <Kpi label={t("evangelism.responses")} value={n(evangelism.responses)} />
                <Kpi label={t("evangelism.consent")} value={n(evangelism.follow_up_consent)} />
              </Block>
            )}
            {"social" in data && (
              <Block title={t("blocks.social")} description={t("social.note")}>
                <Kpi label={t("social.casesOpen")} value={n(social.cases_open)} />
                <Kpi label={t("social.casesNew")} value={n(social.cases_new)} />
                <Kpi label={t("social.aidsPaid")} value={n(social.aids_paid)} />
                <Kpi label={t("social.aidsUsd")} value={social.aids_usd === null || social.aids_usd === undefined ? null : usd(social.aids_usd)} />
              </Block>
            )}
            {"communications" in data && (
              <Block title={t("blocks.communications")}>
                <Kpi label={t("communications.messages")} value={n(comms.messages)} />
                <Kpi label={t("communications.delivered")} value={n(comms.delivered)} />
                <Kpi label={t("communications.failed")} value={n(comms.failed)} tone={Number(comms.failed) ? "warn" : "neutral"} />
              </Block>
            )}
            {"hr" in data && (
              <Block title={t("blocks.hr")} description={t("hr.note")}>
                <Kpi label={t("hr.employees")} value={n(hr.employees)} />
                <Kpi label={t("hr.joined")} value={n(hr.joined)} />
                <Kpi label={t("hr.leave")} value={n(hr.leave_pending)} />
              </Block>
            )}
          </div>
          <ul className="flex flex-col gap-1 text-caption text-neutral-600">
            {sensitive && <li>{t("overview.smallNumbers")}</li>}
            {shown.length < BLOCKS.length && <li>{t("overview.partial")}</li>}
            <li>{t("overview.numbersOnly")}</li>
          </ul>
        </>
      )}
    </>
  );
}

function Block({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Panel title={title} description={description}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</dl>
    </Panel>
  );
}

// Roles and access -----------------------------------------------------------------------------------

type AccessData = NonNullable<Awaited<ReturnType<typeof loadAccess>>>;

export async function AccessView({ context, data }: { context: GovContext; data: AccessData }) {
  const t = await getTranslations("governance");
  const { locale, timeZone, formLabels } = context;
  const date = (value: string) => formatShortDate(value, locale, timeZone);
  const where = (scope: string, branch: string | null) => (scope === "branch" ? (branch ?? "—") : t("access.churchWide"));
  const branches = context.access.branches;
  const roles = data.grantable.map((role) => ({ id: role.id, name: roleName(role.name, locale), organization: role.organization, branches: role.branches }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const people = new Map<string, typeof data.assignments>();
  for (const row of data.assignments) {
    const key = row.email ?? row.name ?? row.id;
    people.set(key, [...(people.get(key) ?? []), row]);
  }
  const canManage = context.access.can("access.manage");

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("access.kpiPeople")} value={formatNumber(people.size, locale)} />
        <Kpi label={t("access.kpiRoles")} value={formatNumber(data.assignments.length, locale)} />
        <Kpi label={t("access.kpiInvitations")} value={formatNumber(data.invitations.length, locale)} tone={data.invitations.length ? "warn" : "neutral"} />
        <Kpi label={t("access.kpiMembers")} value={formatNumber(data.membersWithAccess, locale)} />
      </dl>

      {canManage && roles.length > 0 && (
        <Panel title={t("access.inviteTitle")} description={t("access.inviteBody")}>
          <InviteRoleForm
            roles={roles}
            branches={branches}
            labels={{
              email: t("access.email"), role: t("access.role"), scope: t("access.where"), churchWide: t("access.churchWide"), byEmail: t("access.byEmail"),
              send: t("access.send"), sending: t("access.sending"), linkTitle: t("access.linkTitle"), linkBody: t.raw("access.linkBody") as string, linkField: t("access.linkField"),
              copy: t("access.copy"), copied: t("access.copied"), whatsapp: t("access.whatsapp"), message: t("access.message"), emailed: t.raw("access.emailed") as string, emailFailed: t("access.emailFailed"),
              errors: { ...formLabels.errors, ...formLabels.fields },
            }}
          />
        </Panel>
      )}

      <Panel title={t("access.holdersTitle")} description={t("access.holdersBody")}>
        {people.size === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("access.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {[...people.entries()].map(([key, rows]) => (
              <li key={key} className="flex flex-col gap-2 py-3 md:flex-row md:items-start md:gap-6">
                <div className="min-w-0 md:w-64 md:shrink-0">
                  <p className="font-semibold text-neutral-900">{rows[0].name ?? rows[0].email}</p>
                  {rows[0].email && <p className="truncate text-body-sm text-neutral-600">{rows[0].email}</p>}
                  <p className="text-caption text-neutral-600">{rows[0].last_seen_at ? t("access.lastSeen", { date: date(rows[0].last_seen_at) }) : t("access.neverSeen")}</p>
                </div>
                <ul className="flex min-w-0 flex-1 flex-col gap-2">
                  {rows.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
                      <span className="min-w-0">
                        <span className="font-medium text-neutral-900">{roleName(row.role_name, locale)}</span>
                        <span className="text-neutral-600"> · {where(row.scope_type, row.branch_name)} · {t("access.since", { date: date(row.valid_from) })}</span>
                        {row.granted_by && <span className="text-neutral-600"> · {t("access.grantedBy", { name: row.granted_by })}</span>}
                        {row.is_me && <span className="ml-2"><Badge tone="info">{t("access.you")}</Badge></span>}
                      </span>
                      {canManage && row.can_revoke && (
                        <ActionForm action={revokeRole.bind(null, row.id)} labels={formLabels} submitLabel={t("access.revoke")} variant="secondary" confirm={t("access.revokeConfirm", { role: roleName(row.role_name, locale), name: row.name ?? row.email ?? "" })} connected quiet />
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("access.invitationsTitle")}>
          {data.invitations.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("access.noInvitations")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.invitations.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="font-medium text-neutral-900">{row.email}</span>
                    <span className="block text-neutral-600">
                      {roleName(row.role_name, locale)} · {where(row.scope_type, row.branch_name)} · {t("access.expires", { date: date(row.expires_at) })}
                    </span>
                  </span>
                  {canManage && <ActionForm action={revokeRoleInvitation.bind(null, row.id)} labels={formLabels} submitLabel={t("access.withdraw")} variant="secondary" confirm={t("access.withdrawConfirm")} connected quiet />}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("access.endedTitle")} description={t("access.endedBody")}>
          {data.ended.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("access.noEnded")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.ended.map((row) => (
                <li key={row.id} className="py-2">
                  <span className="font-medium text-neutral-900">{row.name}</span>
                  <span className="block text-neutral-600">
                    {roleName(row.role_name, locale)} · {where(row.scope_type, row.branch_name)} · {date(row.ended_at)}
                    {row.ended_by ? ` · ${t("access.endedBy", { name: row.ended_by })}` : ` · ${t("access.expired")}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

// Audit trail -----------------------------------------------------------------------------------------

type AuditData = NonNullable<Awaited<ReturnType<typeof loadAudit>>>;

function shortValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

export async function AuditView({ context, data, filters }: { context: GovContext; data: AuditData; filters: { area: AuditArea | null; actor: string | null; from: string; to: string; page: number } }) {
  const t = await getTranslations("governance");
  const { locale, timeZone } = context;
  const pages = Math.max(1, Math.ceil(data.total / 50));
  const link = (page: number) => tabHref("audit", { area: filters.area, actor: filters.actor, from: filters.from, to: filters.to, page: String(page) });
  return (
    <>
      <form method="get" action="" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
        <input type="hidden" name="tab" value="audit" />
        <Select id="audit_area" name="area" label={t("audit.area")} defaultValue={filters.area ?? ""}>
          <option value="">{t("audit.allAreas")}</option>
          {AUDIT_AREAS.map((area) => (
            <option key={area} value={area}>
              {t(`areas.${area}`)}
            </option>
          ))}
        </Select>
        <Select id="audit_actor" name="actor" label={t("audit.actor")} defaultValue={filters.actor ?? ""}>
          <option value="">{t("audit.everyone")}</option>
          {data.actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </Select>
        <Input id="audit_from" name="from" type="date" label={t("audit.from")} defaultValue={filters.from} />
        <Input id="audit_to" name="to" type="date" label={t("audit.to")} defaultValue={filters.to} />
        <div>
          <button type="submit" className={buttonClasses("secondary")}>
            {t("filters.show")}
          </button>
        </div>
      </form>

      <Panel title={t("audit.title")} description={t("audit.description", { count: data.total })}>
        {data.rows.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("audit.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.rows.map((row) => {
              const hidden = row.hidden || HIDDEN_AREAS.includes(row.area);
              const columns = row.changed_columns ?? Object.keys(row.new_values ?? row.old_values ?? {});
              return (
                <li key={row.id} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-neutral-600 tabular-nums">{formatShortDate(row.occurred_at, locale, timeZone)} {formatTime(row.occurred_at, locale, timeZone)}</span>
                    <Badge tone={row.action === "DELETE" ? "danger" : row.action === "INSERT" ? "success" : "info"}>{t(`audit.actions.${row.action}`)}</Badge>
                    <span className="font-medium text-neutral-900">{t(`areas.${row.area}`)}</span>
                    <span className="text-neutral-600">{row.table_name}</span>
                  </div>
                  <p className="text-neutral-700">{row.actor_name ? t("audit.by", { name: row.actor_name }) : t("audit.bySystem")}</p>
                  {row.action === "UPDATE" && columns.length > 0 && (
                    hidden ? (
                      <p className="text-neutral-600">{t("audit.fieldsOnly", { fields: columns.join(", ") })}</p>
                    ) : (
                      <details className="text-neutral-700">
                        <summary className="cursor-pointer text-link">{t("audit.fields", { fields: columns.slice(0, 6).join(", ") + (columns.length > 6 ? "…" : "") })}</summary>
                        <dl className="mt-2 grid gap-1">
                          {columns.slice(0, 20).map((column) => (
                            <div key={column} className="flex flex-wrap gap-x-2">
                              <dt className="font-medium text-neutral-900">{column}</dt>
                              <dd className="break-all text-neutral-600">
                                {shortValue(row.old_values?.[column])} → {shortValue(row.new_values?.[column])}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )
                  )}
                  {row.action !== "UPDATE" && hidden && <p className="text-neutral-600">{t("audit.hidden")}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {pages > 1 && (
          <nav aria-label={t("audit.pages")} className="flex items-center justify-between gap-3 text-body-sm">
            {filters.page > 1 ? <Link href={link(filters.page - 1)} className={buttonClasses("secondary")}>{t("audit.previous")}</Link> : <span />}
            <span className="text-neutral-600">{t("audit.page", { page: filters.page, pages })}</span>
            {filters.page < pages ? <Link href={link(filters.page + 1)} className={buttonClasses("secondary")}>{t("audit.next")}</Link> : <span />}
          </nav>
        )}
      </Panel>

      <Panel title={t("audit.accessTitle")} description={t("audit.accessBody")}>
        {data.accessEvents.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("audit.noAccess")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.accessEvents.slice(0, 20).map((row) => (
              <li key={row.id} className="flex flex-wrap gap-x-3 py-2">
                <span className="text-neutral-600 tabular-nums">{formatShortDate(row.occurred_at, locale, timeZone)} {formatTime(row.occurred_at, locale, timeZone)}</span>
                <span className="font-medium text-neutral-900">{t.has(`audit.events.${row.event}`) ? t(`audit.events.${row.event}` as "audit.events.export") : row.event}</span>
                <span className="text-neutral-700">{row.name ?? "—"}</span>
                {row.detail && typeof row.detail.what === "string" && t.has(`audit.files.${row.detail.what}`) && <span className="text-neutral-600">{t(`audit.files.${row.detail.what}` as "audit.files.backup")}</span>}
                {row.detail && typeof row.detail.request === "string" && <span className="text-neutral-600">{row.detail.request}</span>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

// Data-protection requests ---------------------------------------------------------------------------

type PrivacyData = NonNullable<Awaited<ReturnType<typeof loadPrivacy>>>;

function DueLabel({ due, status, today, t }: { due: string; status: string; today: string; t: T }) {
  if (!(DP_OPEN as readonly string[]).includes(status)) return null;
  const left = daysLeft(due, today);
  return <Badge tone={left < 0 ? "danger" : left <= 7 ? "warning" : "neutral"}>{left < 0 ? t("privacy.late", { count: -left }) : t("privacy.daysLeft", { count: left })}</Badge>;
}

export async function PrivacyView({ context, data, show }: { context: GovContext; data: PrivacyData; show: "open" | "closed" }) {
  const t = await getTranslations("governance");
  const { locale, timeZone, formLabels, today } = context;
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const r = data.selected;

  if (r) {
    const can = dpActions(r);
    const act = (name: Parameters<typeof actOnRequest>[1]) => actOnRequest.bind(null, r.id, name);
    return (
      <>
        <div>
          <Link href={tabHref("privacy")} className={buttonClasses("secondary")}>
            {t("privacy.back")}
          </Link>
        </div>
        <Panel title={`${r.number} · ${t(`kinds.${r.kind}`)}`}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={DP_TONE[r.status]}>{t(`statuses.${r.status}`)}</Badge>
            <DueLabel due={r.due_on} status={r.status} today={today} t={t} />
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-2">
            <Fact label={t("privacy.requester")} value={r.requester_name} />
            <Fact label={t("privacy.contact")} value={r.contact} />
            <Fact label={t("privacy.channel")} value={t(`channels.${r.channel as "email"}`)} />
            <Fact label={t("privacy.received")} value={day(r.received_on)} />
            <Fact label={t("privacy.due")} value={day(r.due_on)} />
            <Fact label={t("privacy.linked")} value={r.person_id ? t("privacy.linkedYes") : t("privacy.linkedNo")} />
            <Fact label={t("privacy.identity")} value={r.identity_checked_at ? t("privacy.identityDone", { method: r.identity_method ?? "", name: r.identity_checked_by_name ?? "", date: formatShortDate(r.identity_checked_at, locale, timeZone) }) : t("privacy.identityNot")} />
            {r.export_count > 0 && <Fact label={t("privacy.exports")} value={formatNumber(r.export_count, locale)} />}
          </dl>
          {r.details && (
            <div className="flex flex-col gap-1">
              <p className="text-body-sm font-semibold text-neutral-900">{t("privacy.details")}</p>
              <p className="whitespace-pre-line text-body text-neutral-900">{r.details}</p>
            </div>
          )}
          {r.outcome && <Notice tone="success" title={t("privacy.answer")}>{r.outcome}</Notice>}
          {r.refusal_reason && <Notice tone="error" title={t("privacy.refusal")}>{r.refusal_reason}</Notice>}
        </Panel>

        {(DP_OPEN as readonly string[]).includes(r.status) && (
          <Panel title={t("privacy.nextTitle")} description={t(`privacy.guide.${r.kind}`)}>
            {r.kind === "deletion" && <Notice tone="pending">{t("privacy.deletionWarning")}</Notice>}
            {(can.review || can.resume) && <div className="flex flex-wrap gap-3">
              {can.review && <ActionForm action={act("review")} labels={formLabels} submitLabel={t("privacy.actions.review")} variant="secondary" connected />}
              {can.resume && <ActionForm action={act("resume")} labels={formLabels} submitLabel={t("privacy.actions.resume")} variant="secondary" connected />}
            </div>}
            {can.identity && (
              <ActionForm action={act("identity")} labels={formLabels} submitLabel={t("privacy.actions.identity")} connected>
                <Input id="dp_identity" name="note" label={t("privacy.identityMethod")} helper={t("privacy.identityHelper")} required maxLength={200} />
              </ActionForm>
            )}
            {can.export && (
              <div className="flex flex-col gap-2 border-t border-neutral-200 pt-4">
                <p className="text-body-sm text-neutral-700">{t("privacy.exportBody")}</p>
                <ExportButton requestId={r.id} labels={{ download: t("privacy.export"), working: t("privacy.exporting"), done: t("privacy.exported"), errors: formLabels.errors }} />
              </div>
            )}
            {can.complete && (
              <div className="border-t border-neutral-200 pt-4">
                <ActionForm action={act("complete")} labels={formLabels} submitLabel={t("privacy.actions.complete")} connected>
                  <Textarea id="dp_answer" name="note" label={t("privacy.answerField")} helper={t("privacy.answerHelper")} required maxLength={4000} rows={4} />
                </ActionForm>
              </div>
            )}
            {!can.complete && <p className="text-body-sm text-neutral-600">{t("privacy.identityFirst")}</p>}
            <details className="border-t border-neutral-200 pt-4">
              <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("privacy.otherActions")}</summary>
              <div className="mt-4 flex flex-col gap-6">
                {can.wait && (
                  <ActionForm action={act("wait")} labels={formLabels} submitLabel={t("privacy.actions.wait")} variant="secondary" connected>
                    <Input id="dp_wait" name="note" label={t("privacy.waitField")} required maxLength={4000} />
                  </ActionForm>
                )}
                <ActionForm action={act("refuse")} labels={formLabels} submitLabel={t("privacy.actions.refuse")} variant="secondary" confirm={t("privacy.refuseConfirm")} connected>
                  <Textarea id="dp_refuse" name="note" label={t("privacy.refuseField")} helper={t("privacy.refuseHelper")} required maxLength={1000} rows={3} />
                </ActionForm>
                <ActionForm action={act("withdraw")} labels={formLabels} submitLabel={t("privacy.actions.withdraw")} variant="secondary" confirm={t("privacy.withdrawConfirm")} connected>
                  <p className="text-body-sm text-neutral-600">{t("privacy.withdrawBody")}</p>
                </ActionForm>
              </div>
            </details>
          </Panel>
        )}

        <Panel title={t("privacy.historyTitle")}>
          <ol className="flex flex-col gap-3 text-body-sm">
            {data.events.map((event) => (
              <li key={event.id} className="flex flex-col">
                <span className="text-neutral-600 tabular-nums">
                  {formatShortDate(event.occurred_at, locale, timeZone)} {formatTime(event.occurred_at, locale, timeZone)} · {event.by_name}
                </span>
                <span className="font-medium text-neutral-900">{t(`privacy.events.${event.action}` as "privacy.events.note")}</span>
                {event.note && <span className="whitespace-pre-line text-neutral-700">{event.note}</span>}
              </li>
            ))}
          </ol>
          <ActionForm action={act("note")} labels={formLabels} submitLabel={t("privacy.actions.note")} variant="secondary" resetOnSuccess connected>
            <Textarea id="dp_note" name="note" label={t("privacy.noteField")} required maxLength={4000} rows={2} />
          </ActionForm>
        </Panel>
      </>
    );
  }

  const open = data.requests.filter((row) => (DP_OPEN as readonly string[]).includes(row.status));
  const rows = show === "open" ? open : data.requests.filter((row) => !(DP_OPEN as readonly string[]).includes(row.status));
  const late = open.filter((row) => daysLeft(row.due_on, today) < 0).length;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("privacy.kpiOpen")} value={formatNumber(open.length, locale)} tone={open.length ? "warn" : "neutral"} />
        <Kpi label={t("privacy.kpiLate")} value={formatNumber(late, locale)} tone={late ? "bad" : "neutral"} />
        <Kpi label={t("privacy.kpiYear")} value={formatNumber(data.requests.filter((row) => row.received_on.slice(0, 4) === today.slice(0, 4)).length, locale)} />
        <Kpi label={t("privacy.kpiDone")} value={formatNumber(data.requests.filter((row) => row.status === "completed").length, locale)} />
      </dl>
      <Panel title={t("privacy.listTitle")} description={t("privacy.listBody")}>
        <nav aria-label={t("privacy.listTitle")} className="flex gap-2">
          {(["open", "closed"] as const).map((value) => (
            <Link key={value} href={tabHref("privacy", { show: value })} aria-current={value === show ? "page" : undefined} className={buttonClasses(value === show ? "primary" : "secondary")}>
              {t(`privacy.show.${value}`)}
            </Link>
          ))}
        </nav>
        {rows.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{show === "open" ? t("privacy.noneOpen") : t("privacy.noneClosed")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {rows.map((row) => (
              <li key={row.id}>
                <Link href={tabHref("privacy", { request: row.id })} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
                  <span className="min-w-0">
                    <span className="font-semibold text-neutral-900">{row.number}</span>
                    <span className="text-neutral-700"> · {t(`kinds.${row.kind}`)} · {row.requester_name}</span>
                    <span className="block text-body-sm text-neutral-600">{t("privacy.receivedOn", { date: day(row.received_on), channel: t(`channels.${row.channel as "email"}`) })}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <DueLabel due={row.due_on} status={row.status} today={today} t={t} />
                    <Badge tone={DP_TONE[row.status]}>{t(`statuses.${row.status}`)}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={t("privacy.recordTitle")} description={t("privacy.recordBody")}>
        <ActionForm action={recordRequest} labels={formLabels} submitLabel={t("privacy.record")} resetOnSuccess connected>
          <div className="grid gap-4 md:grid-cols-2">
            <Select id="dp_person" name="person_id" label={t("privacy.person")} helper={t("privacy.personHelper")} defaultValue="">
              <option value="">{t("privacy.notInRegister")}</option>
              {data.people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
            <Input id="dp_name" name="requester_name" label={t("privacy.requester")} required maxLength={160} />
            <Input id="dp_contact" name="contact" label={t("privacy.contact")} maxLength={200} />
            <Select id="dp_kind" name="kind" label={t("privacy.kind")} defaultValue="access">
              {DP_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`kinds.${kind}`)}
                </option>
              ))}
            </Select>
            <Select id="dp_channel" name="channel" label={t("privacy.channel")} defaultValue="in_person">
              {DP_CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {t(`channels.${channel}`)}
                </option>
              ))}
            </Select>
            <Input id="dp_received" name="received_on" type="date" label={t("privacy.received")} defaultValue={today} max={today} required />
          </div>
          <Textarea id="dp_details" name="details" label={t("privacy.details")} helper={t("privacy.detailsHelper")} maxLength={4000} rows={3} />
        </ActionForm>
      </Panel>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col">
      <dt className="text-neutral-600">{label}</dt>
      <dd className="break-words text-neutral-900">{value ?? "—"}</dd>
    </div>
  );
}

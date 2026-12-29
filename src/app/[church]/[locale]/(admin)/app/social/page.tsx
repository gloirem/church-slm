import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Donut, HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import {
  acknowledgeDelivery,
  addStockItem,
  addStockMove,
  cosignAid,
  openCase,
  pastorDecision,
  recordDisbursement,
  distribute,
  refusePayment,
  removeRecurring,
  saveBeneficiary,
  savePartner,
  saveRecurring,
  saveSocialBudget,
  saveSocialSettings,
  setupSocial,
} from "@/modules/social/actions";
import { SocialImportForm } from "@/modules/social/import-form";
import {
  CASE_TYPES,
  CATEGORIES,
  HEADINGS,
  isSocialTab,
  LEVELS,
  MODES,
  PARTNER_KINDS,
  PRIORITIES,
  SOCIAL_TABS,
  socialAbilities,
  socialRoles,
  type SocialTab,
} from "@/modules/social/model";
import { loadFund, loadHelped, loadSocial, loadSocialExtra, loadTeam, socialYear } from "@/modules/social/queries";
import { DecisionForm } from "@/modules/social/decision-form";
import { neverHelped, REGISTER_FILTERS, headingShares, type RegisterFilter } from "@/modules/social/fund";
import { FundView, HeadingShares } from "@/modules/social/fund-view";
import { GiftForm } from "@/modules/social/gift-form";
import { PaidToFields, PayForm } from "@/modules/social/payment";
import { decisionLabels } from "@/modules/social/labels";
import { TeamCommitment } from "@/modules/social/team-view";
import { CaseTypeFields } from "@/modules/social/case-fields";
import { BudgetTable, CalendarView, GuideView, OncallView, OverviewExtras, RegistersView, ReportView, ScheduleView, StatementView, type ViewProps } from "@/modules/social/views";
import { TeamNotes } from "@/modules/governance/team-notes";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("social");
  return { title: t("title") };
}

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  registered: "info",
  assessed: "info",
  in_decision: "warning",
  deferred: "danger",
  granted: "success",
  paid: "success",
  follow_up: "neutral",
  long_term: "neutral",
  closed: "neutral",
  refused: "danger",
  referred: "neutral",
};

/** The social department: dashboard, cases, people, registers, store, budget and settings. */
export default async function SocialPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("social"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const thisYear = Number(today.slice(0, 4));
  const defaultYear = await socialYear(access, thisYear);
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : defaultYear;
  const status = typeof query.status === "string" ? query.status : "open";
  const requested: SocialTab = isSocialTab(query.tab) ? query.tab : "overview";
  const data = await loadSocial(access, year, requested, { status });
  if (!data) return <NoAccess />;
  const loaded = data;
  const canSetUp = access.can("ministries.manage");
  const board = loaded.board;
  if (!board && !canSetUp) return <NoAccess />;
  const tab: SocialTab = board ? requested : "settings";
  const roles = socialRoles(board, (permission) => access.can(permission));
  const can = socialAbilities(roles, board?.can_approve ?? false);
  const month = typeof query.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : tab === "budget" && year !== thisYear ? `${year}-01` : today.slice(0, 7);
  const extra = board ? await loadSocialExtra(access, year, month, tab, board.settings.ministry_id) : null;
  const rate = Number(loaded.budget?.rate ?? 2300);
  const [fundData, helped, team] = await Promise.all([
    board && ["overview", "budget", "fund"].includes(tab) ? loadFund(access, year) : null,
    board && tab === "people" ? loadHelped(access) : null,
    board && tab === "oncall" ? loadTeam(access) : null,
  ]);
  const period = typeof query.period === "string" && new RegExp(`^${year}(-(0[1-9]|1[0-2]))?$`).test(query.period) ? query.period : String(year);
  const shown = (REGISTER_FILTERS as readonly string[]).includes(String(query.show)) ? (query.show as RegisterFilter) : "all";
  const tt = t as unknown as (key: string, values?: Record<string, string | number>) => string;
  const number = (value: number) => formatNumber(Math.round(value), locale);
  const money = (value: number | null | undefined, cur: string) => (value === null || value === undefined ? "—" : `${formatNumber(Math.round(Number(value) * 100) / 100, locale)}\u00a0${cur}`);
  const day = (value: string) => formatDayAndMonth(value, locale);
  const href = (next: SocialTab, extraQuery = "") => `/app/social?tab=${next}${year !== defaultYear ? `&year=${year}` : ""}${extraQuery}`;
  const beneficiaryOptions = (
    <>
      <option value="">—</option>
      {loaded.beneficiaries.filter((row) => !row.archived_at).map((row) => (
        <option key={row.id} value={row.id}>{row.full_name} ({row.number})</option>
      ))}
    </>
  );
  const yearNav = (
    <nav aria-label={t("yearLabel")} className="flex flex-wrap gap-2">
      {[thisYear - 1, thisYear, thisYear + 1].map((value) => (
        <Link key={value} href={`/app/social?tab=${tab}&year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
          {value}
        </Link>
      ))}
    </nav>
  );

  const view: ViewProps | null =
    board && extra
      ? {
          extra,
          board,
          can,
          people: loaded.beneficiaries,
          year,
          month,
          today,
          formLabels,
          t: t as unknown as ViewProps["t"],
          link: (next, params = {}) => `${href(next as SocialTab)}${Object.entries(params).filter(([, value]) => value).map(([key, value]) => `&${key}=${value}`).join("")}`,
        }
      : null;

  // -- Aid lines with the action each role may take -------------------------------------------
  const aidList = (aids: typeof loaded.aids) =>
    aids.length === 0 ? (
      <p className="text-body-sm text-neutral-600">{t("aids.none")}</p>
    ) : (
      <ul className="flex flex-col divide-y divide-neutral-200">
        {aids.map((aid) => (
          <li key={aid.id} className="flex flex-col gap-2 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0">
                <span className="font-medium text-neutral-900">{aid.kind === "cash" ? money(Number(aid.amount), aid.currency ?? "USD") : t("aids.inKind")}</span>
                <span className="text-body-sm text-neutral-700"> · {aid.description}</span>
                <span className="block text-caption text-neutral-600">
                  {[aid.number, t(`headings.${aid.heading}`), aid.case_id ? loaded.caseNumbers.get(aid.case_id) : t("aids.noCase"), aid.beneficiary_id ? loaded.nameOf.get(aid.beneficiary_id) : null].filter(Boolean).join(" · ")}
                </span>
              </p>
              <Badge tone={aid.status === "countersigned" ? "success" : aid.status === "refused" || aid.status === "cancelled" ? "danger" : "warning"}>{t(`aidStatus.${aid.status}`)}</Badge>
            </div>
            {aid.case_id && <Link href={`/app/social/${aid.case_id}`} className="self-start text-caption text-link underline-offset-2 hover:underline">{t("aids.openCase")}</Link>}
            {aid.status === "awaiting_pastor" && can.approve && (
              <DecisionForm id={`pd_${aid.id}`} action={pastorDecision.bind(null, aid.id)} formLabels={formLabels} labels={decisionLabels(tt, t("aids.decide"))} partners={loaded.partners} full={false} defaults={{ heading: aid.heading, mode: "cash", cash: aid.kind === "cash" }} />
            )}
            {aid.status === "granted" && can.treasurer && (
              <PayForm aid={{ ...aid, amount: aid.amount === null ? null : Number(aid.amount) }} fund={fundData?.fund ?? null} today={today} formLabels={formLabels} t={tt} paidTo={aid.beneficiary_id ? loaded.nameOf.get(aid.beneficiary_id) : null} />
            )}
            {aid.status === "paid" && (
              <div className="flex flex-wrap items-center gap-2 text-caption text-neutral-600">
                <span>{t("aids.paidBy", { name: aid.paid_by_name ?? "—", date: aid.paid_on ? day(aid.paid_on) : "" })}</span>
                {can.lead && <ActionForm action={cosignAid.bind(null, aid.id)} labels={formLabels} submitLabel={t("aids.cosign")} variant="secondary" confirm={t("aids.cosignConfirm")} connected quiet />}
                {can.lead && !aid.case_id && (
                  <details>
                    <summary className="cursor-pointer font-medium text-link">{t("aids.refuse")}</summary>
                    <ActionForm action={refusePayment.bind(null, aid.id)} labels={formLabels} submitLabel={t("aids.refuse")} variant="ghost" connected>
                      <Input id={`rf_${aid.id}`} name="note" label={t("aids.reason")} maxLength={600} required />
                    </ActionForm>
                  </details>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    );

  // -- Overview ----------------------------------------------------------------------------
  const overview = () => {
    if (!board) return null;
    const open = (["registered", "assessed", "in_decision", "deferred", "granted", "paid"] as const).reduce((sum, key) => sum + (board.cases_by_status[key] ?? 0), 0);
    const followed = (board.cases_by_status.follow_up ?? 0) + (board.cases_by_status.long_term ?? 0);
    const reserveLow = board.balance_usd !== null && board.balance_usd < board.settings.reserve_floor_usd;
    const todo = [
      [fundData?.income.filter((row) => row.status === "pending").length ?? 0, "todo.income"],
      [board.aids_awaiting_pastor, "todo.pastor"],
      [board.aids_to_pay, "todo.pay"],
      [board.aids_to_cosign, "todo.cosign"],
      [board.late, "todo.late"],
      [board.followups_due, "todo.followups"],
      [board.reviews_due, "todo.reviews"],
    ] as const;
    return (
      <>
        {yearNav}
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-5 [&>*]:min-w-0">
          <Kpi label={t("kpi.fundUsd")} value={money(board.balance_usd, "USD")} note={board.fund_account ?? t("kpi.noFund")} tone={reserveLow ? "warn" : "neutral"} />
          <Kpi label={t("kpi.fundCdf")} value={money(board.balance_cdf, "CDF")} />
          <Kpi label={t("kpi.open")} value={number(open)} note={board.late ? t("kpi.late", { count: board.late }) : undefined} tone={board.late ? "bad" : "neutral"} />
          <Kpi label={t("kpi.followed")} value={number(followed)} />
          <Kpi label={t("kpi.spent", { year })} value={money(Object.values(board.spent).reduce((sum, row) => sum + (row?.usd ?? 0), 0), "USD")} note={t("kpi.income", { amount: money(board.income_usd, "USD") })} />
        </dl>
        {!board.settings.fund_account_id && <Notice tone="info">Le budget est en place. Pour payer les aides, choisissez la caisse du fonds social dans l’onglet Paramètres.</Notice>}
        {reserveLow && <Notice tone="error">{t("reserveLow", { floor: money(board.settings.reserve_floor_usd, "USD") })}</Notice>}
        {(extra?.dangers ?? []).map((row) => (
          <Notice key={row.id} tone="error">
            <Link href={`/app/social/${row.id}`} className="font-semibold underline underline-offset-2">{t("tools.danger.alert", { name: loaded.nameOf.get(row.beneficiary_id) ?? row.number, date: day(row.danger_on!) })}</Link>
          </Notice>
        ))}
        <TeamNotes access={access} team="social" locale={locale} timeZone={church.timeZone} />
        {view && <OverviewExtras {...view} rate={rate} />}
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("todo.title")}>
            {todo.every(([count]) => !count) ? (
              <p className="text-body-sm text-neutral-600">{t("todo.nothing")}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-body-sm">
                {todo.filter(([count]) => count > 0).map(([count, key]) => (
                  <li key={key} className="flex items-center justify-between gap-3">
                    <span className="text-neutral-800">{t(key)}</span>
                    <Badge tone={key === "todo.late" ? "danger" : "warning"}>{count}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={t("charts.needs")} description={t("charts.needsBody")}>
            {LEVELS.some((level) => board.cases_by_level[level]) ? (
              <Donut label={t("charts.needs")} slices={LEVELS.map((level) => ({ label: t(`levels.${level}`), value: board.cases_by_level[level] ?? 0 }))} format={number} />
            ) : (
              <p className="text-body-sm text-neutral-600">{t("charts.noAssessments")}</p>
            )}
          </Panel>
        </div>
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("overview.latest")}>
            {caseTable(loaded.cases)}
            <Link href={href("cases")} className={buttonClasses("secondary", "self-start")}>{t("overview.allCases")}</Link>
          </Panel>
          <Panel title={t("overview.aids")}>{aidList(loaded.aids.filter((aid) => ["awaiting_pastor", "granted", "paid"].includes(aid.status)).slice(0, 8))}</Panel>
        </div>
        {fundData && <HeadingShares data={headingShares(fundData.aids, fundData.cases, new Map(fundData.aids.flatMap((aid) => (aid.case_id ? [[aid.case_id, aid.heading] as const] : []))), String(year), rate)} period={String(year)} rate={rate} locale={locale} t={tt} />}
        {Object.keys(board.cases_by_type).length > 0 && (
          <Panel title={t("charts.types", { year })}>
            <HBars rows={Object.entries(board.cases_by_type).sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ label: t(`types.${type}`), value: count }))} format={number} />
          </Panel>
        )}
      </>
    );
  };

  // -- Cases -------------------------------------------------------------------------------
  function caseTable(rows: typeof loaded.cases) {
    if (rows.length === 0) return <p className="text-body-sm text-neutral-600">{t("cases.none")}</p>;
    return (
      <ul className="flex flex-col divide-y divide-neutral-200">
        {rows.map((row) => {
          const late = row.respond_by && row.respond_by < today && ["registered", "assessed", "in_decision", "deferred"].includes(row.status);
          return (
            <li key={row.id}>
              <Link href={`/app/social/${row.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-neutral-50">
                <span className="min-w-0">
                  <span className="block font-medium text-neutral-900">{loaded.nameOf.get(row.beneficiary_id) ?? "—"}</span>
                  <span className="text-caption text-neutral-600">{[row.number, t(`types.${row.type}`), day(row.opened_on)].join(" · ")}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={row.priority === "P1" ? "danger" : row.priority === "P2" ? "warning" : "neutral"}>{row.priority}</Badge>
                  <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{t(`statuses.${row.status}`)}</Badge>
                  {late && <Badge tone="danger">{t("cases.late")}</Badge>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  const cases = () => (
    <>
      {can.intake && (
        <details className="rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
          <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("cases.new")}</summary>
          <ActionForm action={openCase} labels={formLabels} submitLabel={t("cases.create")} connected resetOnSuccess>
            <div className="grid gap-4 md:grid-cols-3">
              <Select id="nc_ben" name="beneficiary_id" label={t("cases.who")} defaultValue="">{beneficiaryOptions}</Select>
              <Input id="nc_new" name="new_name" label={t("cases.orNew")} maxLength={160} />
              <Select id="nc_cat" name="new_category" label={t("fields.category")} defaultValue="B">
                {CATEGORIES.map((category) => <option key={category} value={category}>{t(`categories.${category}`)}</option>)}
              </Select>
              <Input id="nc_phone" name="new_phone" type="tel" label={t("fields.phone")} maxLength={40} />
              <Input id="nc_place" name="new_place" label={t("fields.place")} maxLength={200} />
              <Input id="nc_by" name="reported_by" label="Signalée par" maxLength={160} />
              <CaseTypeFields label={t("fields.type")} today={today} types={CASE_TYPES.filter((type) => type !== "disaster").map((type) => ({ value: type, label: t(`types.${type}`) }))} />
              <Select id="nc_prio" name="priority" label={t("fields.priority")} defaultValue="P3">
                {PRIORITIES.map((priority) => <option key={priority} value={priority}>{t(`priorities.${priority}`)}</option>)}
              </Select>
              <Input id="nc_date" name="opened_on" type="date" label={t("fields.date")} defaultValue={today} max={today} required />
            </div>
            <Textarea id="nc_sum" name="summary" label={t("cases.summary")} minLength={5} maxLength={2000} rows={3} required />
          </ActionForm>
        </details>
      )}
      <nav aria-label={t("cases.filter")} className="flex flex-wrap gap-2">
        {(["open", "followed", "closed", "all"] as const).map((value) => (
          <Link key={value} href={href("cases", `&status=${value}`)} aria-current={value === status ? "page" : undefined} className={buttonClasses(value === status ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {t(`cases.filters.${value}`)}
          </Link>
        ))}
      </nav>
      <Panel>{caseTable(loaded.cases)}</Panel>
    </>
  );

  // -- People and partners -------------------------------------------------------------------
  const never = helped ? neverHelped(loaded.beneficiaries, helped.aids, helped.moves) : [];
  const people = () => (
    <>
      {can.intake && (
        <details className="rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
          <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("people.add")}</summary>
          <ActionForm action={saveBeneficiary.bind(null, null)} labels={formLabels} submitLabel={t("people.addSubmit")} connected resetOnSuccess>
            {beneficiaryFields("nb", null)}
          </ActionForm>
        </details>
      )}
      <Panel title={t("people.title", { count: loaded.beneficiaries.length })} description={t("people.body")}>
        {loaded.beneficiaries.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("people.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {loaded.beneficiaries.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-3">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-neutral-900">{row.full_name}</span>
                  <Badge>{t(`categories.${row.category}`)}</Badge>
                  {row.team_member && <Badge tone="warning">{t("people.teamMember")}</Badge>}
                </p>
                <p className="text-caption text-neutral-600">{[row.number, row.place, row.phone, row.household_size ? t("people.household", { count: row.household_size }) : null].filter(Boolean).join(" · ")}</p>
                {can.desk && (
                  <details>
                    <summary className="cursor-pointer text-caption font-medium text-link">{t("people.edit")}</summary>
                    <ActionForm action={saveBeneficiary.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                      {beneficiaryFields(`eb_${row.id}`, row)}
                    </ActionForm>
                  </details>
                )}
                <DeleteRecord kind="beneficiary" id={row.id} allowed={can.lead} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {never.length > 0 && (
        <Panel title={t("tools.never.title", { count: never.length })} description={t("tools.never.body")}>
          <ul className="flex flex-wrap gap-2 text-body-sm">{never.map((row) => <li key={row.id} className="rounded-full border border-neutral-200 px-3 py-1">{row.full_name}</li>)}</ul>
        </Panel>
      )}
      <Panel title={t("partners.title")} description={t("partners.body")}>
        {loaded.partners.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("partners.none")}</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {loaded.partners.map((row) => (
              <li key={row.id} className="rounded-md border border-neutral-200 p-3 text-body-sm">
                <p className="font-medium text-neutral-900">{row.name} <span className="font-normal text-neutral-600">· {t(`partnerKinds.${row.kind}`)}</span></p>
                {row.services && <p className="text-neutral-700">{row.services}</p>}
                {row.terms && <p className="text-neutral-700"><span className="text-neutral-600">{t("tools.partner.terms")}&nbsp;: </span>{row.terms}</p>}
                {(row.contact || row.phone) && <p className="text-caption text-neutral-600">{[row.contact, row.phone].filter(Boolean).join(" · ")}</p>}
                {can.desk && (
                  <details>
                    <summary className="cursor-pointer text-caption font-medium text-link">{t("people.edit")}</summary>
                    <ActionForm action={savePartner.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>{partnerFields(`pe_${row.id}`, row)}</ActionForm>
                  </details>
                )}
                <DeleteRecord kind="partner" id={row.id} allowed={can.lead} />
              </li>
            ))}
          </ul>
        )}
        {can.desk && (
          <details>
            <summary className="cursor-pointer text-body-sm font-medium text-link">{t("partners.add")}</summary>
            <ActionForm action={savePartner.bind(null, null)} labels={formLabels} submitLabel={t("partners.addSubmit")} connected resetOnSuccess>
              {partnerFields("pa", null)}
            </ActionForm>
          </details>
        )}
      </Panel>
    </>
  );
  function partnerFields(prefix: string, row: (typeof loaded.partners)[number] | null) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <Input id={`${prefix}_name`} name="name" label={t("fields.name")} maxLength={160} defaultValue={row?.name ?? ""} required />
        <Select id={`${prefix}_kind`} name="kind" label={t("fields.type")} defaultValue={row?.kind ?? "health"}>
          {PARTNER_KINDS.map((kind) => <option key={kind} value={kind}>{t(`partnerKinds.${kind}`)}</option>)}
        </Select>
        <Input id={`${prefix}_contact`} name="contact" label={t("fields.contact")} maxLength={300} defaultValue={row?.contact ?? ""} />
        <Input id={`${prefix}_phone`} name="phone" type="tel" label={t("fields.phone")} maxLength={40} defaultValue={row?.phone ?? ""} />
        <Input id={`${prefix}_services`} name="services" label={t("partners.services")} maxLength={1000} defaultValue={row?.services ?? ""} />
        <Input id={`${prefix}_terms`} name="terms" label={t("tools.partner.terms")} maxLength={1000} defaultValue={row?.terms ?? ""} />
      </div>
    );
  }
  function beneficiaryFields(prefix: string, row: (typeof loaded.beneficiaries)[number] | null) {
    return (
      <>
        <div className="grid gap-4 md:grid-cols-3">
          <Input id={`${prefix}_name`} name="full_name" label={t("fields.name")} minLength={2} maxLength={160} defaultValue={row?.full_name ?? ""} required />
          <Select id={`${prefix}_cat`} name="category" label={t("fields.category")} defaultValue={row?.category ?? "B"}>
            {CATEGORIES.map((category) => <option key={category} value={category}>{t(`categories.${category}`)}</option>)}
          </Select>
          <Input id={`${prefix}_phone`} name="phone" type="tel" label={t("fields.phone")} maxLength={40} defaultValue={row?.phone ?? ""} />
          <Input id={`${prefix}_place`} name="place" label={t("fields.place")} maxLength={200} defaultValue={row?.place ?? ""} />
          <Input id={`${prefix}_hh`} name="household_size" inputMode="numeric" label={t("fields.household")} defaultValue={row?.household_size ? String(row.household_size) : ""} />
          <Input id={`${prefix}_by`} name="birth_year" inputMode="numeric" label={t("fields.birthYear")} defaultValue={row?.birth_year ? String(row.birth_year) : ""} />
          <Input id={`${prefix}_gu`} name="guardian" label={t("fields.guardian")} maxLength={160} defaultValue={row?.guardian ?? ""} className="md:col-span-2" />
          <Select id={`${prefix}_sex`} name="sex" label="Sexe" defaultValue={row?.sex ?? ""}><option value="">—</option><option value="F">Femme</option><option value="M">Homme</option></Select>
          <Input id={`${prefix}_fam`} name="family" label="Situation familiale" maxLength={200} defaultValue={row?.family ?? ""} />
          <Input id={`${prefix}_sch`} name="school" label="École et classe" maxLength={200} defaultValue={row?.school ?? ""} />
          <Input id={`${prefix}_spo`} name="sponsor" label="Parrain ou marraine" maxLength={160} defaultValue={row?.sponsor ?? ""} />
          <Input id={`${prefix}_fac`} name="facility" label="Établissement (détenu)" maxLength={200} defaultValue={row?.facility ?? ""} />
          <label className="flex items-center gap-2 self-end pb-2 text-body-sm"><input type="checkbox" name="team_member" defaultChecked={row?.team_member ?? false} className="size-4" /> {t("people.teamMemberBox")}</label>
        </div>
        <Textarea id={`${prefix}_notes`} name="notes" label={t("fields.notes")} maxLength={2000} rows={2} defaultValue={row?.notes ?? ""} />
      </>
    );
  }

  // -- Store -------------------------------------------------------------------------------
  const store = () => {
    const stock = new Map<string, number>();
    for (const move of loaded.moves) stock.set(move.item_id, (stock.get(move.item_id) ?? 0) + (move.direction === "in" ? 1 : -1) * Number(move.quantity));
    const itemName = new Map(loaded.items.map((item) => [item.id, item]));
    const available = loaded.items.filter((item) => (stock.get(item.id) ?? 0) > 0);
    const seen = new Set<string>();
    const waiting = new Set(loaded.moves.filter((move) => { const first = move.batch && !move.acknowledged && !seen.has(move.batch); if (move.batch) seen.add(move.batch); return first; }).map((move) => move.id));
    return (
      <>
        <Panel title={t("store.title")} description={t("store.body")}>
          {loaded.items.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("store.none")}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {loaded.items.map((item) => (
                <li key={item.id} className="rounded-md border border-neutral-200 p-3">
                  <p className="text-body-sm text-neutral-600">{item.name}</p>
                  <p className="font-display text-h3 font-semibold text-neutral-900 tabular-nums">{formatNumber(stock.get(item.id) ?? 0, locale)} <span className="text-body-sm font-normal text-neutral-600">{item.unit}</span></p>
                  {(() => { const next = loaded.moves.filter((move) => move.item_id === item.id && move.direction === "in" && move.expires_on && move.expires_on >= today).map((move) => move.expires_on as string).sort()[0]; return next && (stock.get(item.id) ?? 0) > 0 ? <p className="text-caption text-neutral-600">À utiliser avant le {day(next)}</p> : null; })()}
                </li>
              ))}
            </ul>
          )}
          {can.team && (
            <div className="flex flex-col gap-4">
              <details>
                <summary className="cursor-pointer text-body font-semibold text-link">{t("tools.gift.title")}</summary>
                <div className="mt-3"><GiftForm formLabels={formLabels} today={today} items={loaded.items} headings={Object.fromEntries(HEADINGS.map((heading) => [heading, t(`headings.${heading}`)]))} labels={{ submit: t("tools.gift.submit"), kind: t("tools.gift.kind"), goods: t("tools.gift.goods"), cash: t("tools.gift.cash"), date: t("fields.date"), donor: t("store.donor"), donorHelper: t("tools.gift.donorHelper"), receivedWith: t("tools.gift.receivedWith"), item: t("store.item"), quantity: t("store.quantity"), unit: t("store.unit"), unitHelper: t("tools.gift.unitHelper"), expires: t("tools.gift.expires"), value: t("tools.gift.value"), amount: t("fields.amount"), currency: t("fields.currency"), wish: t("tools.gift.wish"), free: t("tools.gift.free"), note: t("fields.notes"), receiptGiven: t("tools.gift.receiptGiven") }} /></div>
              </details>
              {available.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-body font-semibold text-link">{t("tools.give.title")}</summary>
                  <div className="mt-3">
                    <ActionForm action={distribute} labels={formLabels} submitLabel={t("tools.give.submit")} connected resetOnSuccess>
                      <p className="text-body-sm text-neutral-700">{t("tools.give.body")}</p>
                      <div className="grid gap-3 md:grid-cols-3">
                        <Input id="dt_date" name="moved_on" type="date" label={t("fields.date")} defaultValue={today} max={today} required />
                        <Select id="dt_ben" name="beneficiary_id" label={t("store.to")} defaultValue="">{beneficiaryOptions}</Select>
                        <Input id="dt_house" name="household" label={t("tools.give.household")} maxLength={160} />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {[1, 2, 3, 4].map((n) => (
                          <div key={n} className="grid grid-cols-[1fr_7rem] gap-2">
                            <Select id={`dt_i${n}`} name={`item${n}`} label={t("tools.give.item", { n })} defaultValue=""><option value="">—</option>{available.map((item) => <option key={item.id} value={item.id}>{item.name} ({formatNumber(stock.get(item.id) ?? 0, locale)} {item.unit})</option>)}</Select>
                            <Input id={`dt_q${n}`} name={`quantity${n}`} inputMode="decimal" label={t("store.quantity")} />
                          </div>
                        ))}
                      </div>
                      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="acknowledged" className="size-5" /> {t("tools.pay.acknowledged")}</label>
                    </ActionForm>
                  </div>
                </details>
              )}
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-link">{t("tools.store.other")}</summary>
                <div className="mt-3 grid gap-6 lg:grid-cols-2">
                  {loaded.items.length > 0 && (
                <ActionForm action={addStockMove} labels={formLabels} submitLabel={t("store.record")} connected resetOnSuccess>
                  <div className="grid gap-3 md:grid-cols-3">
                    <Select id="mv_item" name="item_id" label={t("store.item")} defaultValue={loaded.items[0]?.id}>
                      {loaded.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </Select>
                    <Select id="mv_dir" name="direction" label={t("store.direction")} defaultValue="in">
                      <option value="in">{t("store.in")}</option>
                      <option value="out">{t("store.out")}</option>
                    </Select>
                    <Input id="mv_qty" name="quantity" inputMode="decimal" label={t("store.quantity")} required />
                    <Input id="mv_date" name="moved_on" type="date" label={t("fields.date")} defaultValue={today} required />
                    <Input id="mv_note" name="note" label={t("tools.store.why")} maxLength={300} required className="md:col-span-2" />
                  </div>
                </ActionForm>
                  )}
              <ActionForm action={addStockItem} labels={formLabels} submitLabel={t("store.addItem")} variant="secondary" connected resetOnSuccess>
                <Input id="si_name" name="name" label={t("store.item")} maxLength={120} required />
                <Input id="si_unit" name="unit" label={t("store.unit")} maxLength={30} defaultValue={t("store.defaultUnit")} required />
              </ActionForm>
                </div>
              </details>
            </div>
          )}
        </Panel>
        {loaded.moves.length > 0 && (
          <Panel title={t("store.moves")}>
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {loaded.moves.slice(0, 60).map((move) => (
                <li key={move.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="text-neutral-900">
                    {day(move.moved_on)} · {move.direction === "in" ? "+" : "−"}{formatNumber(Number(move.quantity), locale)} {itemName.get(move.item_id)?.unit} {itemName.get(move.item_id)?.name}
                  </span>
                  <span className="text-neutral-600">
                    {move.direction === "in"
                      ? [move.donor, move.value_amount ? money(Number(move.value_amount), move.value_currency ?? "USD") : null, move.wish ? t("tools.gift.for", { heading: t(`headings.${move.wish}`) }) : null, move.received_with ? t("tools.gift.with", { name: move.received_with }) : null, move.donor && move.received_with ? t(move.receipt_given ? "tools.gift.receiptYes" : "tools.gift.receiptNo") : null, move.note].filter(Boolean).join(" · ")
                      : [move.beneficiary_id ? loaded.nameOf.get(move.beneficiary_id) : move.household, move.beneficiary_id || move.household ? t(move.acknowledged ? "store.ack" : "tools.give.unsigned") : null, move.note].filter(Boolean).join(" · ")}
                  </span>
                  {can.team && waiting.has(move.id) && <ActionForm action={acknowledgeDelivery.bind(null, move.batch!)} labels={formLabels} submitLabel={t("tools.give.sign")} variant="ghost" connected quiet />}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </>
    );
  };

  // -- Budget and money ----------------------------------------------------------------------
  const budget = () => {
    const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
    const recurringFields = (prefix: string, row: (typeof loaded.recurring)[number] | null) => (
      <>
        <div className="grid gap-3 md:grid-cols-5">
          <Input id={`${prefix}_label`} name="label" label={t("fields.label")} maxLength={160} defaultValue={row?.label ?? ""} required className="md:col-span-2" />
          <Select id={`${prefix}_head`} name="heading" label={t("fields.heading")} defaultValue={row?.heading ?? "other"}>
            {HEADINGS.map((heading) => <option key={heading} value={heading}>{t(`headings.${heading}`)}</option>)}
          </Select>
          <Input id={`${prefix}_amount`} name="amount" inputMode="decimal" label={t("fields.amount")} defaultValue={row ? String(row.amount) : ""} required />
          <Select id={`${prefix}_cur`} name="currency" label={t("fields.currency")} defaultValue={row?.currency ?? "USD"}><option value="USD">USD</option><option value="CDF">CDF</option></Select>
          <Input id={`${prefix}_day`} name="day" type="number" min={1} max={28} label={t("recurring.dayLabel")} defaultValue={String(row?.day ?? 10)} required />
        </div>
        <fieldset className="flex flex-wrap gap-3 text-body-sm">
          <legend className="pb-1 font-semibold text-neutral-900">{t("recurring.months")}</legend>
          {Array.from({ length: 12 }, (_, index) => (
            <label key={index} className="flex items-center gap-1.5"><input type="checkbox" name="month" value={index + 1} defaultChecked={row?.months.includes(index + 1) ?? false} className="size-4" /> {monthName(index + 1)}</label>
          ))}
        </fieldset>
        {loaded.beneficiaries.length > 0 && (
          <fieldset className="flex max-h-48 flex-wrap gap-3 overflow-y-auto text-body-sm">
            <legend className="pb-1 font-semibold text-neutral-900">Bénéficiaires</legend>
            {loaded.beneficiaries.filter((person) => !person.archived_at).map((person) => (
              <label key={person.id} className="flex items-center gap-1.5"><input type="checkbox" name="beneficiary" value={person.id} defaultChecked={row?.beneficiary_ids.includes(person.id) ?? false} className="size-4" /> {person.full_name}</label>
            ))}
          </fieldset>
        )}
      </>
    );
    const yearly = (row: (typeof loaded.recurring)[number]) => Number(row.amount) * row.months.length;
    return (
      <>
        {yearNav}
        <Panel title={t("budget.title", { year })} description={loaded.budget?.source ?? t("budget.body")}>
          {loaded.budget ? (
            <>
              <p className="font-display text-h2 font-semibold text-neutral-900 tabular-nums">{money(Number(loaded.budget.total_usd), "USD")}</p>
              {board && extra && <BudgetTable extra={extra} board={board} t={t as unknown as ViewProps["t"]} rate={rate} />}
            </>
          ) : (
            <p className="text-body-sm text-neutral-600">{t("budget.none")}</p>
          )}
          {can.lead && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("budget.edit")}</summary>
              <ActionForm action={saveSocialBudget.bind(null, year)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                <div className="grid gap-3 md:grid-cols-4">
                  <Input id="sb_total" name="total_usd" inputMode="decimal" label={t("budget.total")} defaultValue={String(loaded.budget?.total_usd ?? 0)} required />
                  {HEADINGS.map((heading) => (
                    <Input key={heading} id={`sb_${heading}`} name={`env_${heading}`} inputMode="decimal" label={t(`headings.${heading}`)} defaultValue={String((loaded.budget?.envelopes as Record<string, number> | null)?.[heading] ?? 0)} />
                  ))}
                </div>
                <Input id="sb_source" name="source" label={t("budget.source")} maxLength={300} defaultValue={loaded.budget?.source ?? ""} />
              </ActionForm>
            </details>
          )}
        </Panel>
        {view && loaded.budget && <ScheduleView {...view} />}
        <Panel title={t("recurring.title", { year })} description={t("recurring.body")}>
          {loaded.recurring.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("recurring.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {loaded.recurring.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-body-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-neutral-900">{row.label}</span>
                    <span className="text-caption text-neutral-600">{t(`headings.${row.heading}`)} · {row.months.map(monthName).join(", ")} · {t("recurring.day", { day: row.day })}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 tabular-nums">
                    {money(Number(row.amount), row.currency)}
                    <span className="text-caption text-neutral-600">({t("recurring.perYear", { amount: money(yearly(row), row.currency) })})</span>
                    {can.lead && <ActionForm action={removeRecurring.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("recurring.removeConfirm")} connected quiet />}
                  </span>
                  {can.lead && (
                    <details className="basis-full">
                      <summary className="cursor-pointer text-caption font-medium text-link">{t("people.edit")}</summary>
                      <ActionForm action={saveRecurring.bind(null, year, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                        {recurringFields(`re_${row.id}`, row)}
                      </ActionForm>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {can.lead && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("recurring.add")}</summary>
              <ActionForm action={saveRecurring.bind(null, year, null)} labels={formLabels} submitLabel={t("recurring.addSubmit")} connected resetOnSuccess>
                {recurringFields("rc", null)}
              </ActionForm>
            </details>
          )}
        </Panel>
        {can.treasurer && (
          <Panel title={t("disburse.title")} description={t("disburse.body")}>
            {board && <p className="text-body-sm text-neutral-700">{t("tools.pay.threshold", { usd: money(board.settings.threshold_usd, "USD"), cdf: money(board.settings.threshold_cdf, "CDF") })}</p>}
            <ActionForm action={recordDisbursement} labels={formLabels} submitLabel={t("disburse.submit")} confirm={t("disburse.confirm")} connected resetOnSuccess>
              <div className="grid gap-3 md:grid-cols-4">
                <Select id="db_rec" name="recurring_id" label={t("disburse.recurring")} defaultValue="">
                  <option value="">—</option>
                  {loaded.recurring.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
                </Select>
                <Select id="db_ben" name="beneficiary_id" label={t("disburse.beneficiary")} defaultValue="" required>{beneficiaryOptions}</Select>
                <Select id="db_head" name="heading" label={t("fields.heading")} defaultValue="other">
                  {HEADINGS.map((heading) => <option key={heading} value={heading}>{t(`headings.${heading}`)}</option>)}
                </Select>
                <Input id="db_date" name="paid_on" type="date" label={t("fields.date")} defaultValue={today} max={today} required />
                <Input id="db_amount" name="amount" inputMode="decimal" label={t("fields.amount")} required />
                <Select id="db_cur" name="currency" label={t("fields.currency")} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
                <Select id="db_mode" name="mode" label={t("fields.mode")} defaultValue="cash">
                  {MODES.filter((mode) => mode !== "in_kind").map((mode) => <option key={mode} value={mode}>{t(`modes.${mode}`)}</option>)}
                </Select>
                <Input id="db_receipt" name="receipt" label={t("fields.receipt")} maxLength={120} />
                <PaidToFields id="db" t={tt} />
              </div>
              <Input id="db_desc" name="description" label={t("fields.description")} minLength={10} maxLength={600} required />
            </ActionForm>
          </Panel>
        )}
        <Panel title={t("aids.title")} description={t("aids.body")}>{aidList(loaded.aids)}</Panel>
      </>
    );
  };

  // -- Settings ----------------------------------------------------------------------------
  const settings = () => {
    const s = board?.settings;
    return (
      <>
        {!loaded.settings && <Notice tone="info">{t("setup.notYet")}</Notice>}
        {loaded.settings && !board && <Notice tone="info">{t("setup.confidential")}</Notice>}
        {canSetUp && (
          <Panel title={t("setup.title")} description={t("setup.body")}>
            {loaded.ministries.length === 0 ? (
              <p className="text-body-sm text-neutral-700">{t("setup.noMinistry")} <Link href="/app/ministries" className="text-link underline">{t("setup.toMinistries")}</Link></p>
            ) : (
              <ActionForm action={setupSocial} labels={formLabels} submitLabel={t("save")} connected>
                <div className="grid gap-4 md:grid-cols-2">
                  <Select id="su_min" name="ministry_id" label={t("setup.ministry")} defaultValue={loaded.settings?.ministry_id ?? ""} required>
                    <option value="" disabled>—</option>
                    {loaded.ministries.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </Select>
                  {access.can("finance.manage") ? (
                    <Select id="su_acc" name="fund_account_id" label={t("setup.account")} defaultValue={loaded.settings?.fund_account_id ?? ""}>
                      <option value="">—</option>
                      {loaded.accounts.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                    </Select>
                  ) : (
                    <p className="self-end text-body-sm text-neutral-600">{t("setup.accountByFinance")}</p>
                  )}
                </div>
                <p className="text-caption text-neutral-600">{t("setup.teamHint")}</p>
              </ActionForm>
            )}
          </Panel>
        )}
        {loaded.settings && (can.lead || canSetUp) && (
          <Panel title={t("import.title")} description={t("import.body")}>
            <SocialImportForm
              labels={{
                choose: t("import.choose"),
                chooseHelper: t("import.chooseHelper"),
                notSocialFile: t("import.notSocialFile"),
                found: t("import.found"),
                years: t("import.years"),
                recurring: t("import.recurring"),
                partners: t("import.partners"),
                peopleKept: t("import.peopleKept"),
                start: t("import.start"),
                working: t("import.working"),
                done: t("import.done"),
                errors: { invalid: t("import.errors.invalid"), notAllowed: t("import.errors.notAllowed"), failed: t("import.errors.failed"), signedOut: t("import.errors.signedOut"), notConnected: t("import.errors.notConnected") },
              }}
            />
          </Panel>
        )}
        {s && (
          <Panel title={t("rules.title")} description={t("rules.body")}>
            <dl className="grid gap-3 text-body-sm sm:grid-cols-2 xl:grid-cols-4">
              <div><dt className="text-neutral-600">{t("rules.threshold")}</dt><dd className="font-semibold">{money(s.threshold_usd, "USD")} · {money(s.threshold_cdf, "CDF")}</dd></div>
              <div><dt className="text-neutral-600">{t("rules.floor")}</dt><dd className="font-semibold">{money(s.reserve_floor_usd, "USD")}</dd></div>
              <div><dt className="text-neutral-600">{t("rules.maxUrgent")}</dt><dd className="font-semibold">{s.max_urgent_per_year}</dd></div>
              <div><dt className="text-neutral-600">{t("rules.scale")}</dt><dd className="font-semibold">{(["member", "spouse", "parent"] as const).map((key) => `${t(`scale.${key}`)} ${money(Number(s.bereavement_scale?.[key] ?? 0), "USD")}`).join(" · ")}</dd></div>
            </dl>
            <HBars rows={HEADINGS.map((heading) => ({ label: t(`headings.${heading}`), value: Number(s.fund_split?.[heading] ?? 0) }))} format={(value) => `${value}\u00a0%`} />
            {can.lead && (
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-link">{t("rules.edit")}</summary>
                <ActionForm action={saveSocialSettings} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                  <div className="grid gap-3 md:grid-cols-4">
                    <Input id="st_usd" name="threshold_usd" inputMode="decimal" label={t("rules.thresholdUsd")} defaultValue={String(s.threshold_usd)} required />
                    <Input id="st_cdf" name="threshold_cdf" inputMode="decimal" label={t("rules.thresholdCdf")} defaultValue={String(s.threshold_cdf)} required />
                    <Input id="st_floor" name="reserve_floor_usd" inputMode="decimal" label={t("rules.floor")} defaultValue={String(s.reserve_floor_usd)} required />
                    <Input id="st_max" name="max_urgent" type="number" min={0} max={52} label={t("rules.maxUrgent")} defaultValue={String(s.max_urgent_per_year)} required />
                    {(["member", "spouse", "parent"] as const).map((key) => (
                      <Input key={key} id={`st_${key}`} name={key} inputMode="decimal" label={`${t("rules.scale")} · ${t(`scale.${key}`)}`} defaultValue={String(s.bereavement_scale?.[key] ?? 0)} required />
                    ))}
                  </div>
                  <fieldset className="grid gap-3 md:grid-cols-4">
                    <legend className="pb-1 text-body-sm font-semibold text-neutral-900">{t("rules.split")}</legend>
                    {HEADINGS.map((heading) => (
                      <Input key={heading} id={`sp_${heading}`} name={`split_${heading}`} inputMode="decimal" label={`${t(`headings.${heading}`)} (%)`} defaultValue={String(s.fund_split?.[heading] ?? 0)} required />
                    ))}
                  </fieldset>
                </ActionForm>
              </details>
            )}
          </Panel>
        )}
        {s && (
          <Panel title={t("documents.title")} description={t("documents.body")}>
            <dl className="grid gap-3 text-body-sm md:grid-cols-2">
              {CASE_TYPES.filter((type) => type !== "disaster").map((type) => (
                <div key={type}>
                  <dt className="font-semibold text-neutral-900">{t(`types.${type}`)}</dt>
                  <dd className="text-neutral-700">{t(`documents.${type}`)}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </>
    );
  };

  const sections: Record<SocialTab, () => React.ReactNode> = {
    overview,
    cases,
    people,
    store,
    budget,
    settings,
    registers: () => view && <RegistersView {...view} register={typeof query.reg === "string" ? query.reg : ""} />,
    statement: () => view && <StatementView {...view} />,
    calendar: () => view && <CalendarView {...view} />,
    report: () => view && <>{yearNav}<ReportView {...view} /></>,
    fund: () => view && fundData && <FundView data={fundData} view={view} period={period} filter={shown} rate={rate} locale={locale} userId={access.userId ?? null} t={tt} />,
    oncall: () => view && <><TeamCommitment team={team ?? []} lead={can.lead} today={today} formLabels={formLabels} t={tt} locale={locale} /><OncallView {...view} /></>,
    guide: () => view && <GuideView {...view} />,
  };
  const tabs = board ? SOCIAL_TABS : (["settings"] as const);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {board && (
        <div className="flex flex-wrap items-center gap-2">
          {roles.map((role) => <Badge key={role} tone="info">{t(`roles.${role}`)}</Badge>)}
          {board.can_approve && <Badge tone="info">{t("roles.pastor")}</Badge>}
          <span className="text-caption text-neutral-600">{t("confidential")}</span>
        </div>
      )}
      <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1 md:flex-wrap print:hidden">
        {tabs.map((value) => (
          <Link key={value} href={href(value)} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`tabs.${value}`)}
          </Link>
        ))}
      </nav>
      {sections[tab]()}
    </>
  );
}

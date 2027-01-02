import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { AreaLines, HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { isEvangelismDepartment } from "@/modules/ministries/home";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import {
  addInteraction,
  addPlan,
  addReferral,
  assignWorker,
  connectToChurch,
  decide,
  purgeOldResponses,
  saveCampaign,
  saveEvangelismSettings,
  saveNeeds,
  saveStrategy,
  setFollowUp,
  setReferral,
  submitForApproval,
  withdrawConsent,
} from "@/modules/evangelism/actions";
import { FieldForms } from "@/modules/evangelism/field-forms";
import {
  AGE_GROUPS,
  CATEGORIES,
  CHANNELS,
  EVANGELISM_TABS,
  FIELD_REQUESTS,
  INTERACTION_KINDS,
  isEvangelismTab,
  LANGUAGES,
  MANUAL_FOLLOW_UP,
  OPEN_FOLLOW_UP,
  PERIODS,
  REFERRAL_TARGETS,
  share,
  type EvangelismTab,
} from "@/modules/evangelism/model";
import { DigitalView } from "@/modules/evangelism/digital-view";
import { loadDigital, loadMissions, loadPrayer } from "@/modules/evangelism/extension-queries";
import { MissionsView } from "@/modules/evangelism/missions-view";
import { PrayerView } from "@/modules/evangelism/prayer-view";
import { loadEvangelism, loadEvangelismTools } from "@/modules/evangelism/queries";
import { csv, stageOf, STEPS } from "@/modules/evangelism/timetable";
import { Alerts, BudgetView, PersonSteps, ReportsView, TeamView, Timetable } from "@/modules/evangelism/tools-view";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("evangelism");
  return { title: t("title") };
}

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { draft: "neutral", submitted: "warning", approved: "success", returned: "danger", postponed: "warning", completed: "info", cancelled: "neutral" };

/** Evangelism: counts for leadership, campaigns, follow-up of those who asked for it, the year's strategy, and the field. */
export default async function EvangelismPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("evangelism"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const thisYear = Number(today.slice(0, 4));
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : thisYear;
  const responseId = typeof query.r === "string" && UUID_SCHEMA.safeParse(query.r).success ? query.r : null;
  const requested: EvangelismTab = isEvangelismTab(query.tab) ? query.tab : access.can("evangelism.view") ? "overview" : "field";
  const data = await loadEvangelism(access, year, requested, responseId);
  if (!data) return <NoAccess />;
  const inField = data.fieldCount > 0;
  const allowed: EvangelismTab[] = EVANGELISM_TABS.filter((tab) =>
    tab === "overview" || tab === "strategy" || tab === "team" || tab === "budget" || tab === "reports"
      ? data.canView
      : tab === "campaigns"
        ? data.canView || inField
        : tab === "settings"
          ? data.canManage && access.branchesFor("evangelism.manage").length === access.branches.length
          : tab === "followup"
            ? data.canManage || inField || data.assignedCount > 0
            : tab === "missions"
              ? data.canView || data.canManage || data.myMissions > 0
              : tab === "prayer"
                ? true
                : tab === "digital"
                  ? data.canView || data.canManage || inField
                  : inField || data.canManage,
  );
  if (allowed.length === 0) return <NoAccess />;
  const tab: EvangelismTab = allowed.includes(requested) ? requested : allowed[0];
  const personQuery = typeof query.q === "string" ? query.q.slice(0, 60) : "";
  // The contacts of the year go out only for those who coordinate the follow-up.
  const contactRows = tab === "reports" && data.canManage ? (await loadEvangelism(access, year, "followup", null))?.responses.filter((row) => row.consent_follow_up && row.responded_on.startsWith(String(year))) ?? [] : [];
  const people = tab === "reports" ? contactRows : data.responses;
  const tools = await loadEvangelismTools(access, year, tab === "reports" && contactRows.length ? "reports" : tab, people.map((row) => row.id), personQuery);
  const tt = t as unknown as (key: string, values?: Record<string, string | number>) => string;
  const shared = { tools, year, today, locale, formLabels, t: tt };
  const number = (value: number) => formatNumber(Math.round(value), locale);
  const pct = (value: number | null) => (value === null ? "—" : `${value}\u00a0%`);
  const usd = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const day = (value: string) => formatDayAndMonth(value, locale);
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const campaignTitle = new Map(data.campaigns.map((row) => [row.id, row.title]));
  const href = (next: EvangelismTab, extra = "") => `/app/evangelism?tab=${next}${year !== thisYear ? `&year=${year}` : ""}${extra}`;
  const manageBranches = access.branchesFor("evangelism.manage");
  const yearNav = (
    <nav aria-label={t("yearLabel")} className="flex flex-wrap gap-2">
      {[thisYear - 1, thisYear, thisYear + 1].map((value) => (
        <Link key={value} href={`/app/evangelism?tab=${tab}&year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
          {value}
        </Link>
      ))}
    </nav>
  );
  const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
  const periodLabel = (period: string) => (period.startsWith("q") ? t("periods.quarter", { n: period.slice(1) }) : new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, Number(period.slice(1)) - 1, 1))));

  // -- Overview: counts only ------------------------------------------------------------------
  const overview = () => {
    const d = data.dashboard;
    if (!d) return <Notice tone="info">{t("overview.none")}</Notice>;
    const funnel = [
      ["responses", d.responses],
      ["consented", d.consented],
      ["assigned", d.assigned],
      ["contacted", d.contacted],
      ["discipleship", d.discipleship],
      ["connected", d.connected],
    ] as const;
    return (
      <>
        {yearNav}
        <Alerts tools={tools} locale={locale} t={tt} />
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-6 [&>*]:min-w-0">
          <Kpi label={t("kpi.reached")} value={number(d.reached)} note={t("kpi.selfReported")} />
          <Kpi label={t("kpi.responses")} value={number(d.responses)} note={t("kpi.decisions", { count: d.responses_by_request.decision ?? 0 })} />
          <Kpi label={t("kpi.consented")} value={number(d.consented)} note={pct(share(d.consented, d.responses))} />
          <Kpi label={t("kpi.assigned")} value={pct(share(d.assigned, d.consented))} note={d.awaiting ? t("kpi.awaiting", { count: d.awaiting }) : undefined} tone={d.awaiting ? "warn" : "good"} />
          <Kpi label={t("kpi.contacted")} value={pct(share(d.contacted, d.assigned))} note={d.overdue ? t("kpi.overdue", { count: d.overdue }) : undefined} tone={d.overdue ? "bad" : "neutral"} />
          <Kpi label={t("kpi.connected")} value={number(d.connected)} note={t("kpi.discipleship", { count: d.discipleship })} />
        </dl>
        <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
          <Panel title={t("overview.months", { year })} className="xl:col-span-2">
            <AreaLines label={t("overview.months", { year })} labels={d.by_month.map((row) => monthName(row.month))} series={[{ name: t("kpi.reached"), values: d.by_month.map((row) => row.reached) }, { name: t("kpi.responses"), values: d.by_month.map((row) => row.responses) }]} format={number} />
          </Panel>
          <Panel title={t("overview.funnel")} description={t("overview.funnelBody")}>
            <HBars rows={funnel.map(([key, value]) => ({ label: t(`funnel.${key}`), value }))} format={number} />
          </Panel>
        </div>
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          {d.strategy ? (
            <Panel title={t("overview.targets", { title: d.strategy.title })}>
              <HBars
                rows={[
                  { label: t("kpi.reached"), value: d.reached, of: d.strategy.target_reached ?? undefined },
                  { label: t("kpi.responses"), value: d.responses, of: d.strategy.target_responses ?? undefined },
                  { label: t("funnel.contacted"), value: d.contacted, of: d.strategy.target_followed ?? undefined },
                ]}
                format={number}
              />
            </Panel>
          ) : (
            <Panel title={t("overview.noStrategy")}><Link href={href("strategy")} className={buttonClasses("secondary", "self-start")}>{t("tabs.strategy")}</Link></Panel>
          )}
          {d.by_branch.length > 1 && (
            <Panel title={t("overview.branches")}>
              <HBars rows={d.by_branch.map((row) => ({ label: branchName.get(row.branch_id) ?? "—", value: row.reached, hint: t("overview.branchResponses", { count: row.responses }) }))} format={number} />
            </Panel>
          )}
          <Panel title={t("overview.money")}>
            <p className="font-display text-h2 font-semibold text-neutral-900 tabular-nums">{usd(d.spent_usd)}</p>
            <p className="text-body-sm text-neutral-600">{t("overview.moneyBody")}</p>
          </Panel>
        </div>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-6 [&>*]:min-w-0">
          <Kpi label={t("kpi.missions")} value={number(Object.entries(d.missions.by_status).filter(([status]) => ["approved", "completed"].includes(status)).reduce((sum, [, n]) => sum + n, 0))} note={t("kpi.missionTeam", { count: d.missions.participants })} />
          <Kpi label={t("kpi.missionReached")} value={number(d.missions.reached)} note={t("kpi.selfReported")} />
          <Kpi label={t("kpi.prayer")} value={number(d.prayer.participants)} note={t("kpi.prayerCommitments", { count: d.prayer.commitments })} />
          <Kpi label={t("kpi.online")} value={number(d.online)} />
          <Kpi label={t("kpi.reporters")} value={number(d.reporters)} />
          <Kpi label={t("kpi.interactions")} value={number(d.interactions)} />
        </dl>
        <Panel title={t("definitions.title")}>
          <dl className="grid gap-3 text-body-sm md:grid-cols-2">
            {(["reached", "responses", "consented", "assigned", "contacted", "connected", "online", "reporters", "interactions", "missionReached", "prayer"] as const).map((key) => (
              <div key={key}><dt className="font-semibold text-neutral-900">{t(`kpi.${key}`)}</dt><dd className="text-neutral-700">{t(`definitions.${key}`)}</dd></div>
            ))}
          </dl>
        </Panel>
      </>
    );
  };

  // -- Campaigns --------------------------------------------------------------------------------
  const campaignFields = (prefix: string) => (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Input id={`${prefix}_title`} name="title" label={t("fields.title")} minLength={3} maxLength={160} required className="md:col-span-2" />
        <Select id={`${prefix}_cat`} name="category" label={t("fields.category")} defaultValue="street">
          {CATEGORIES.map((category) => <option key={category} value={category}>{t(`categories.${category}`)}</option>)}
        </Select>
        <Select id={`${prefix}_branch`} name="branch_id" label={t("fields.branch")} defaultValue={manageBranches[0]?.id}>
          {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </Select>
        <Input id={`${prefix}_start`} name="starts_on" type="date" label={t("fields.start")} required />
        <Input id={`${prefix}_end`} name="ends_on" type="date" label={t("fields.end")} required />
        <Input id={`${prefix}_theme`} name="theme" label={t("fields.theme")} maxLength={200} />
        <Input id={`${prefix}_refs`} name="bible_refs" label={t("fields.bibleRefs")} maxLength={300} />
        <Input id={`${prefix}_budget`} name="budget_usd" inputMode="decimal" label={t("fields.budget")} />
        <Input id={`${prefix}_target`} name="target_community" label={t("fields.target")} maxLength={300} />
        <Input id={`${prefix}_loc`} name="location" label={t("fields.location")} maxLength={300} className="md:col-span-2" />
      </div>
      <Textarea id={`${prefix}_desc`} name="description" label={t("fields.description")} maxLength={3000} rows={2} />
      <div className="grid gap-3 md:grid-cols-2">
        <Textarea id={`${prefix}_log`} name="logistics" label={t("fields.logistics")} maxLength={2000} rows={2} />
        <Textarea id={`${prefix}_prayer`} name="prayer_programme" label={t("fields.prayer")} maxLength={2000} rows={2} />
      </div>
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="minors_involved" className="size-4" /> {t("fields.minors")}</label>
      <Textarea id={`${prefix}_safe`} name="safeguarding_note" label={t("fields.safeguarding")} maxLength={2000} rows={2} />
    </>
  );
  const campaigns = () => (
    <>
      {data.canManage && manageBranches.length > 0 && (
        <details className="rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
          <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("campaigns.new")}</summary>
          <ActionForm action={saveCampaign.bind(null, null)} labels={formLabels} submitLabel={t("campaigns.create")} connected resetOnSuccess>
            {campaignFields("nc")}
          </ActionForm>
        </details>
      )}
      <Panel>
        {data.campaigns.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("campaigns.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.campaigns.map((row) => (
              <li key={row.id}>
                <Link href={`/app/evangelism/${row.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
                  <span className="min-w-0">
                    <span className="block font-medium text-neutral-900">{row.title}</span>
                    <span className="text-caption text-neutral-600">{[t(`categories.${row.category}`), branchName.get(row.branch_id), `${day(row.starts_on)} – ${day(row.ends_on)}`, row.location].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex gap-1.5">
                    {row.minors_involved && <Badge tone="warning">{t("campaigns.minors")}</Badge>}
                    <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{t(`statuses.${row.status}`)}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );

  // -- Follow-up ------------------------------------------------------------------------------
  const followup = () => {
    const mine = data.responses.filter((row) => row.worker_person_id && row.worker_person_id === data.me);
    const awaiting = data.canManage ? data.responses.filter((row) => row.follow_up_status === "awaiting_assignment") : [];
    const overdue = data.canManage ? data.responses.filter((row) => row.follow_up_status && ["assigned", "first_contact_pending", "scheduled"].includes(row.follow_up_status) && row.due_on && row.due_on < today) : [];
    const recorded = data.responses.filter((row) => row.recorded_by === access.userId && row.worker_person_id !== data.me);
    const others = data.canManage ? data.responses.filter((row) => !awaiting.includes(row) && !overdue.includes(row) && !mine.includes(row)) : recorded;
    const list = (rows: typeof data.responses, empty: string) =>
      rows.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={href("followup", `&r=${row.id}`)} className={`flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-neutral-50 ${row.id === responseId ? "bg-brand-soft" : ""}`}>
                <span className="min-w-0">
                  <span className="block font-medium text-neutral-900">{row.full_name ?? t("followup.anonymous")}</span>
                  <span className="text-caption text-neutral-600">{[row.reference, row.requests.map((request) => t(`requests.${request}`)).join(", "), row.campaign_id ? campaignTitle.get(row.campaign_id) : null, day(row.responded_on)].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {row.age_band === "minor" && <Badge tone="warning">{t("ageBands.minor")}</Badge>}
                  {row.follow_up_status ? <Badge tone={row.follow_up_status === "declined" ? "danger" : row.follow_up_status === "connected" ? "success" : "info"}>{t(`followStatus.${row.follow_up_status}`)}</Badge> : <Badge>{t("followup.noConsent")}</Badge>}
                  {row.due_on && row.due_on < today && row.follow_up_status && (OPEN_FOLLOW_UP as readonly string[]).includes(row.follow_up_status) && <Badge tone="danger">{t("followup.late")}</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      );
    const r = data.selected;
    const closed = !r || !r.consent_follow_up || r.consent_withdrawn_at !== null || ["declined", "closed", "connected"].includes(r.follow_up_status ?? "");
    return (
      <>
        <Notice tone="info">{t("followup.privacy")}</Notice>
        {r && (
          <Panel title={`${r.full_name ?? t("followup.anonymous")} · ${r.reference}`}>
            <div className="flex flex-wrap gap-1.5">
              {r.requests.map((request) => <Badge key={request}>{t(`requests.${request}`)}</Badge>)}
              {r.follow_up_status && <Badge tone="info">{t(`followStatus.${r.follow_up_status}`)}</Badge>}
            </div>
            <dl className="grid gap-2 text-body-sm sm:grid-cols-2">
              {r.phone && <div><dt className="inline text-neutral-600">{t("field.phone")}&nbsp;: </dt><dd className="inline">{r.phone}</dd></div>}
              {r.email && <div><dt className="inline text-neutral-600">{t("field.email")}&nbsp;: </dt><dd className="inline">{r.email}</dd></div>}
              {r.channel && <div><dt className="inline text-neutral-600">{t("field.channel")}&nbsp;: </dt><dd className="inline">{t(`channels.${r.channel}`)}</dd></div>}
              {r.language && <div><dt className="inline text-neutral-600">{t("field.language")}&nbsp;: </dt><dd className="inline">{t(`languages.${r.language}`)}</dd></div>}
              {(r.age_group || r.sex) && <div><dt className="inline text-neutral-600">{t("field.ageBand")}&nbsp;: </dt><dd className="inline">{[r.sex ? t(r.sex === "F" ? "field.woman" : "field.man") : null, r.age_group ? t(`ageGroups.${r.age_group}`) : null].filter(Boolean).join(", ")}</dd></div>}
              {r.place && <div><dt className="inline text-neutral-600">{t("field.place")}&nbsp;: </dt><dd className="inline">{r.place}</dd></div>}
              {r.due_on && <div><dt className="inline text-neutral-600">{t("followup.due")}&nbsp;: </dt><dd className="inline">{day(r.due_on)}</dd></div>}
              <div><dt className="inline text-neutral-600">{t("followup.recordedBy")}&nbsp;: </dt><dd className="inline">{r.recorded_by_name}</dd></div>
            </dl>
            {(r.needs || (data.canManage && !r.anonymised_at)) && (
              <div className="flex flex-col gap-1 text-body-sm">
                {r.needs && <p className="whitespace-pre-line text-neutral-800"><b>{t("field.needs")}&nbsp;: </b>{r.needs}</p>}
                {!closed && (
                  <details>
                    <summary className="cursor-pointer text-caption font-medium text-link">{t("tools.steps.needsEdit")}</summary>
                    <ActionForm action={saveNeeds.bind(null, r.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected><Textarea id="nd_text" name="needs" label={t("field.needs")} maxLength={1000} rows={2} defaultValue={r.needs ?? ""} /></ActionForm>
                  </details>
                )}
              </div>
            )}
            <PersonSteps person={r} done={tools.steps} canTick={(data.canManage || r.worker_person_id === data.me) && !["declined", "closed"].includes(r.follow_up_status ?? "")} today={today} locale={locale} formLabels={formLabels} t={tt} />
            {r.prayer_request && <p className="rounded-md bg-neutral-50 p-3 text-body-sm whitespace-pre-line text-neutral-800">{r.prayer_request}</p>}
            {r.consent_withdrawn_at && <Notice tone="error">{t("followup.withdrawn")}</Notice>}
            {!r.consent_follow_up && !r.consent_withdrawn_at && <Notice tone="info">{t("followup.noConsentBody")}</Notice>}
            {data.interactions.length > 0 && (
              <ol className="flex flex-col gap-2 border-l-2 border-neutral-200 pl-4 text-body-sm">
                {data.interactions.map((item) => (
                  <li key={item.id}>
                    <span className="block font-medium text-neutral-900">{t(`kinds.${item.kind}`)} · {item.outcome}</span>
                    {item.notes && <span className="block whitespace-pre-line text-neutral-700">{item.notes}</span>}
                    <span className="text-caption text-neutral-600">{item.by_name} · {day(item.happened_on)}{item.next_on ? ` · ${t("followup.next", { date: day(item.next_on) })}` : ""}</span>
                  </li>
                ))}
              </ol>
            )}
            {data.referrals.length > 0 && (
              <ul className="flex flex-col gap-2 text-body-sm">
                {data.referrals.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-neutral-200 p-2">
                    <span>{t(`targets.${item.target}`)}{item.target_label ? ` · ${item.target_label}` : ""} <Badge>{t(`referralStatus.${item.status}`)}</Badge></span>
                    {item.status === "invited" && (
                      <ActionForm action={setReferral.bind(null, item.id)} labels={formLabels} submitLabel={t("save")} variant="ghost" connected quiet>
                        <Select id={`rs_${item.id}`} name="status" label={t("followup.referralStatus")} defaultValue="started">
                          <option value="started">{t("referralStatus.started")}</option>
                          <option value="declined">{t("referralStatus.declined")}</option>
                        </Select>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {data.canManage && r.consent_follow_up && !r.consent_withdrawn_at && !["connected", "declined", "closed"].includes(r.follow_up_status ?? "") && (
              <ActionForm action={assignWorker.bind(null, r.id)} labels={formLabels} submitLabel={r.worker_person_id ? t("followup.reassign") : t("followup.assign")} variant="secondary" connected>
                <Select id="as_worker" name="worker_person_id" label={t("followup.worker")} defaultValue={r.worker_person_id ?? ""} required>
                  <option value="" disabled>—</option>
                  {data.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                </Select>
              </ActionForm>
            )}
            {!closed && r.follow_up_status !== "awaiting_assignment" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <ActionForm action={addInteraction.bind(null, r.id)} labels={formLabels} submitLabel={t("followup.record")} connected resetOnSuccess>
                  <div className="grid gap-3 md:grid-cols-3">
                    <Select id="in_kind" name="kind" label={t("followup.kind")} defaultValue="call">
                      {INTERACTION_KINDS.map((kind) => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}
                    </Select>
                    <Input id="in_date" name="happened_on" type="date" label={t("field.date")} defaultValue={today} max={today} required />
                    <Input id="in_next" name="next_on" type="date" label={t("followup.nextOn")} min={today} />
                  </div>
                  <Input id="in_outcome" name="outcome" label={t("followup.outcome")} minLength={2} maxLength={300} required />
                  <Textarea id="in_notes" name="notes" label={t("followup.notes")} maxLength={2000} rows={2} />
                </ActionForm>
                <div className="flex flex-col gap-4">
                  <ActionForm action={setFollowUp.bind(null, r.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                    <Select id="fu_status" name="status" label={t("followup.status")} defaultValue={(MANUAL_FOLLOW_UP as readonly string[]).includes(r.follow_up_status ?? "") ? (r.follow_up_status ?? "contacted") : "contacted"}>
                      {MANUAL_FOLLOW_UP.map((status) => <option key={status} value={status}>{t(`followStatus.${status}`)}</option>)}
                    </Select>
                  </ActionForm>
                  <details>
                    <summary className="cursor-pointer text-body-sm font-medium text-link">{t("followup.refer")}</summary>
                    <ActionForm action={addReferral.bind(null, r.id)} labels={formLabels} submitLabel={t("followup.referSubmit")} variant="secondary" connected resetOnSuccess>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Select id="rf_target" name="target" label={t("followup.target")} defaultValue="new_believers">
                          {REFERRAL_TARGETS.map((target) => <option key={target} value={target}>{t(`targets.${target}`)}</option>)}
                        </Select>
                        <Input id="rf_label" name="target_label" label={t("followup.targetLabel")} maxLength={200} />
                      </div>
                      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="consent_confirmed" className="size-4" required /> {t("followup.referConsent")}</label>
                    </ActionForm>
                  </details>
                  <details>
                    <summary className="cursor-pointer text-body-sm font-medium text-link">{t("followup.connect")}</summary>
                    <ActionForm action={connectToChurch.bind(null, r.id)} labels={formLabels} submitLabel={t("followup.connectSubmit")} variant="secondary" confirm={t("followup.connectConfirm")} connected>
                      <Select id="cn_branch" name="branch_id" label={t("fields.branch")} defaultValue={r.branch_id}>
                        {access.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                      </Select>
                      {!r.full_name && <p className="text-caption text-danger-ink">{t("followup.needName")}</p>}
                    </ActionForm>
                  </details>
                </div>
              </div>
            )}
            {r.consent_follow_up && !r.consent_withdrawn_at && (
              <ActionForm action={withdrawConsent.bind(null, r.id)} labels={formLabels} submitLabel={t("followup.withdraw")} variant="ghost" confirm={t("followup.withdrawConfirm")} connected quiet />
            )}
          </Panel>
        )}
        {(data.canManage || mine.length > 0) && <Timetable people={data.canManage ? data.responses : mine} done={tools.steps} workers={new Map(data.workers.map((worker) => [worker.id, worker.name]))} canTick={(person) => data.canManage || person.worker_person_id === data.me} today={today} locale={locale} formLabels={formLabels} href={(id) => href("followup", `&r=${id}`)} t={tt} />}
        {mine.length > 0 && <Panel title={t("followup.mine", { count: mine.length })}>{list(mine, "")}</Panel>}
        {data.canManage && (
          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <Panel title={t("followup.awaiting", { count: awaiting.length })}>{list(awaiting, t("followup.noneAwaiting"))}</Panel>
            <Panel title={t("followup.overdue", { count: overdue.length })}>{list(overdue, t("followup.noneOverdue"))}</Panel>
          </div>
        )}
        <Panel title={data.canManage ? t("followup.all") : t("followup.recorded")}>{list(others, t("followup.noneAll"))}</Panel>
      </>
    );
  };

  // -- Strategy and plans -------------------------------------------------------------------------
  const strategy = () => {
    const current = data.strategies.find((row) => row.year === year);
    const plans = current ? data.plans.filter((row) => row.strategy_id === current.id) : [];
    const approvalControls = (kind: "strategy" | "plan", id: string, status: string, editableBy: boolean) => (
      <div className="flex flex-wrap items-end gap-2">
        {editableBy && ["draft", "returned"].includes(status) && <ActionForm action={submitForApproval.bind(null, kind, id)} labels={formLabels} submitLabel={t("approval.submit")} variant="secondary" connected quiet />}
        {data.canApprove && status === "submitted" && (
          <ActionForm action={decide.bind(null, kind, id)} labels={formLabels} submitLabel={t("approval.record")} variant="secondary" connected>
            <div className="grid gap-3 md:grid-cols-2">
              <Select id={`dc_${id}`} name="decision" label={t("approval.decision")} defaultValue="approved">
                <option value="approved">{t("approval.approve")}</option>
                <option value="returned">{t("approval.return")}</option>
              </Select>
              <Input id={`dn_${id}`} name="note" label={t("approval.note")} maxLength={1000} />
            </div>
          </ActionForm>
        )}
      </div>
    );
    const orgManager = data.canManage && manageBranches.length === access.branches.length;
    return (
      <>
        {yearNav}
        <Panel title={current ? current.title : t("strategy.none", { year })} description={t("strategy.body")}>
          {current && (
            <>
              <div className="flex flex-wrap gap-2"><Badge tone={STATUS_TONE[current.status] ?? "neutral"}>{t(`statuses.${current.status}`)}</Badge></div>
              {current.vision && <p className="whitespace-pre-line text-body text-neutral-900">{current.vision}</p>}
              {current.objectives && <p className="whitespace-pre-line text-body-sm text-neutral-700">{current.objectives}</p>}
              <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Kpi label={t("strategy.targetReached")} value={current.target_reached === null ? null : number(current.target_reached)} />
                <Kpi label={t("strategy.targetResponses")} value={current.target_responses === null ? null : number(current.target_responses)} />
                <Kpi label={t("strategy.targetFollowed")} value={current.target_followed === null ? null : number(current.target_followed)} />
                <Kpi label={t("fields.budget")} value={current.budget_usd === null ? null : usd(Number(current.budget_usd))} />
              </dl>
              {approvalControls("strategy", current.id, current.status, orgManager)}
            </>
          )}
          {orgManager && (!current || ["draft", "returned"].includes(current.status)) && (
            <details open={!current}>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{current ? t("strategy.edit") : t("strategy.create", { year })}</summary>
              <ActionForm action={saveStrategy.bind(null, current?.id ?? null)} labels={formLabels} submitLabel={t("save")} connected>
                <input type="hidden" name="year" value={year} />
                <Input id="st_title" name="title" label={t("fields.title")} minLength={3} maxLength={160} defaultValue={current?.title ?? ""} required />
                <Textarea id="st_vision" name="vision" label={t("strategy.vision")} maxLength={3000} rows={2} defaultValue={current?.vision ?? ""} />
                <Textarea id="st_obj" name="objectives" label={t("strategy.objectives")} maxLength={4000} rows={3} defaultValue={current?.objectives ?? ""} />
                <div className="grid gap-3 md:grid-cols-4">
                  <Input id="st_tr" name="target_reached" inputMode="numeric" label={t("strategy.targetReached")} defaultValue={current?.target_reached?.toString() ?? ""} />
                  <Input id="st_tp" name="target_responses" inputMode="numeric" label={t("strategy.targetResponses")} defaultValue={current?.target_responses?.toString() ?? ""} />
                  <Input id="st_tf" name="target_followed" inputMode="numeric" label={t("strategy.targetFollowed")} defaultValue={current?.target_followed?.toString() ?? ""} />
                  <Input id="st_b" name="budget_usd" inputMode="decimal" label={t("fields.budget")} defaultValue={current?.budget_usd?.toString() ?? ""} />
                </div>
              </ActionForm>
            </details>
          )}
        </Panel>
        {current && (
          <Panel title={t("plans.title", { year })} description={t("plans.body")}>
            {plans.length === 0 && <p className="text-body-sm text-neutral-600">{t("plans.none")}</p>}
            <ul className="flex flex-col divide-y divide-neutral-200">
              {plans.map((plan) => (
                <li key={plan.id} className="flex flex-col gap-2 py-3">
                  <p className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-neutral-900">{plan.title}</span>
                    <Badge tone={STATUS_TONE[plan.status] ?? "neutral"}>{t(`statuses.${plan.status}`)}</Badge>
                  </p>
                  <p className="text-caption text-neutral-600 first-letter:uppercase">{[periodLabel(plan.period), plan.branch_id ? branchName.get(plan.branch_id) : t("wholeChurch"), plan.target_reached ? t("plans.reach", { count: plan.target_reached }) : null, plan.budget_usd ? usd(Number(plan.budget_usd)) : null].filter(Boolean).join(" · ")}</p>
                  {plan.objectives && <p className="text-body-sm text-neutral-700">{plan.objectives}</p>}
                  {approvalControls("plan", plan.id, plan.status, data.canManage && (plan.branch_id ? manageBranches.some((branch) => branch.id === plan.branch_id) : orgManager))}
                </li>
              ))}
            </ul>
            {data.canManage && (
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-link">{t("plans.add")}</summary>
                <ActionForm action={addPlan} labels={formLabels} submitLabel={t("plans.addSubmit")} connected resetOnSuccess>
                  <input type="hidden" name="strategy_id" value={current.id} />
                  <div className="grid gap-3 md:grid-cols-3">
                    <Input id="pl_title" name="title" label={t("fields.title")} minLength={3} maxLength={160} required />
                    <Select id="pl_period" name="period" label={t("plans.period")} defaultValue="q1">
                      {PERIODS.map((period) => <option key={period} value={period}>{periodLabel(period)}</option>)}
                    </Select>
                    <Select id="pl_branch" name="branch_id" label={t("fields.branch")} defaultValue={orgManager ? "" : manageBranches[0]?.id}>
                      {orgManager && <option value="">{t("wholeChurch")}</option>}
                      {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                    </Select>
                    <Input id="pl_tr" name="target_reached" inputMode="numeric" label={t("strategy.targetReached")} />
                    <Input id="pl_tp" name="target_responses" inputMode="numeric" label={t("strategy.targetResponses")} />
                    <Input id="pl_b" name="budget_usd" inputMode="decimal" label={t("fields.budget")} />
                  </div>
                  <Textarea id="pl_obj" name="objectives" label={t("strategy.objectives")} maxLength={3000} rows={2} />
                </ActionForm>
              </details>
            )}
          </Panel>
        )}
      </>
    );
  };

  // -- Field ------------------------------------------------------------------------------
  const field = () => {
    const open = data.campaigns.filter((row) => ["approved", "completed"].includes(row.status) && (data.fieldIds.has(row.id) || data.canManage));
    if (open.length === 0) return <Notice tone="info">{t("field.noCampaign")}</Notice>;
    return (
      <FieldForms
        campaigns={open.map((row) => ({ id: row.id, title: row.title, branchId: row.branch_id }))}
        locations={data.locations}
        today={today}
        labels={{
          campaign: t("field.campaign"),
          place: t("field.place"),
          noPlace: t("field.noPlace"),
          date: t("field.date"),
          activityTitle: t("field.activityTitle"),
          reached: t("field.reached"),
          prayers: t("field.prayers"),
          infoRequests: t("field.infoRequests"),
          decisions: t("field.decisions"),
          team: t("field.team"),
          notes: t("field.notes"),
          needsPastor: t("field.needsPastor"),
          sendActivity: t("field.sendActivity"),
          responseTitle: t("field.responseTitle"),
          responseHelp: t("field.responseHelp"),
          requests: Object.fromEntries(FIELD_REQUESTS.map((request) => [request, t(`requests.${request}`)])),
          name: t("field.name"),
          consent: t("field.consent"),
          consentHelp: t("field.consentHelp"),
          ageBand: t("field.ageBand"),
          ageGroups: Object.fromEntries(AGE_GROUPS.map((group) => [group, t(`ageGroups.${group}`)])),
          notSaid: t("ageBands.unknown"),
          sex: t("field.sex"),
          woman: t("field.woman"),
          man: t("field.man"),
          needs: t("field.needs"),
          reconciliations: t("field.reconciliations"),
          tracts: t("field.tracts"),
          bibles: t("field.bibles"),
          testimony: t("field.testimony"),
          cost: t("field.cost"),
          currency: t("campaign.currency"),
          tooManyDecisions: t("field.tooManyDecisions"),
          guardian: t("field.guardian"),
          phone: t("field.phone"),
          email: t("field.email"),
          channel: t("field.channel"),
          channels: Object.fromEntries(CHANNELS.map((channel) => [channel, t(`channels.${channel}`)])),
          language: t("field.language"),
          languages: Object.fromEntries(LANGUAGES.map((language) => [language, t(`languages.${language}`)])),
          prayerRequest: t("field.prayerRequest"),
          sendResponse: t("field.sendResponse"),
          sent: t("field.sent"),
          savedOffline: t("field.savedOffline"),
          pending: t.raw("field.pending") as string,
          sendNow: t("field.sendNow"),
          errors: { invalid: t("field.errors.invalid"), notAllowed: t("field.errors.notAllowed"), refused: t("field.errors.refused"), signedOut: t("field.errors.signedOut"), failed: t("field.errors.failed") },
        }}
      />
    );
  };

  // -- Settings ----------------------------------------------------------------------------
  const settings = () => (
    <Panel title={t("settings.title")} description={t("settings.body")}>
      <ActionForm action={saveEvangelismSettings} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
        <div className="grid gap-3 md:grid-cols-2">
          <Input id="se_days" name="first_contact_days" type="number" min={1} max={30} label={t("settings.firstContact")} defaultValue={String(data.settings?.first_contact_days ?? 3)} required />
          <Input id="se_ret" name="retention_months" type="number" min={3} max={120} label={t("settings.retention")} defaultValue={String(data.settings?.retention_months ?? 24)} required />
        </div>
      </ActionForm>
      <ActionForm action={purgeOldResponses} labels={formLabels} submitLabel={t("settings.purge")} variant="ghost" confirm={t("settings.purgeConfirm")} connected>
        <p className="text-body-sm text-neutral-700">{t("settings.purgeBody")}</p>
      </ActionForm>
    </Panel>
  );

  const pick = (key: string) => (typeof query[key] === "string" && UUID_SCHEMA.safeParse(query[key]).success ? (query[key] as string) : null);
  const [{ data: departments }, missionData, prayerData, digitalData] = await Promise.all([
    access.supabase!.from("ministries").select("id, code, name").eq("organization_id", access.organizationId!).eq("status", "active"),
    tab === "missions" ? loadMissions(access, pick("m"), personQuery) : null,
    tab === "prayer" ? loadPrayer(access, pick("p")) : null,
    tab === "digital" ? loadDigital(access, year) : null,
  ]);
  const host = tab === "digital" ? (await headers()).get("host") : null;
  const origin = host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : "";
  const missions = () => (missionData ? <MissionsView access={access} data={missionData} year={year} locale={locale} today={today} formLabels={formLabels} personQuery={personQuery} yearNav={yearNav} /> : <NoAccess />);
  const prayer = () => (prayerData ? <PrayerView access={access} data={prayerData} year={year} locale={locale} today={today} formLabels={formLabels} /> : <NoAccess />);
  const digital = () => (digitalData ? <DigitalView access={access} data={digitalData} year={year} locale={locale} today={today} formLabels={formLabels} origin={origin} /> : <NoAccess />);
  const team = () => <>{yearNav}<TeamView {...shared} canManage={data.canManage} branches={manageBranches} personQuery={personQuery} /></>;
  const budget = () => <>{yearNav}<BudgetView {...shared} canSet={data.canManage && manageBranches.length === access.branches.length} branches={data.canManage ? manageBranches : []} /></>;
  const reports = () => {
    const sheet = contactRows.length
      ? csv([
          [t("field.date"), t("field.name"), t("field.phone"), t("field.place"), t("field.ageBand"), t("tools.reports.answer"), t("field.needs"), ...STEPS.map(({ step }) => t(`tools.steps.names.${step}`)), t("tools.steps.reached"), t("followup.status")],
          ...contactRows.map((row) => [row.responded_on, row.full_name, row.phone, row.place, row.age_group ? t(`ageGroups.${row.age_group}`) : "", row.requests.map((request) => t(`requests.${request}`)).join(", "), row.needs, ...STEPS.map(({ step }) => tools.steps.find((mark) => mark.response_id === row.id && mark.step === step)?.done_on ?? ""), stageOf(row.id, tools.steps) >= 0 ? t(`tools.steps.names.${STEPS[stageOf(row.id, tools.steps)].step}`) : t("tools.steps.met"), row.follow_up_status ? t(`followStatus.${row.follow_up_status}`) : ""]),
        ])
      : null;
    return <><div className="print:hidden">{yearNav}</div><ReportsView {...shared} titles={campaignTitle} categories={new Map(data.campaigns.map((row) => [row.id, row.category]))} contacts={sheet} /></>;
  };
  const department = (departments ?? []).find((row) => isEvangelismDepartment(row));
  const sections: Record<EvangelismTab, () => React.ReactNode> = { team, budget, reports, overview, campaigns, missions, prayer, followup, digital, strategy, field, settings };
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={department ? <Link href={`/app/ministries/${department.id}`} className={buttonClasses("secondary")}>{t("departmentTeam")}</Link> : undefined} />
      <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1 md:flex-wrap print:hidden">
        {allowed.map((value) => (
          <Link key={value} href={href(value)} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`tabs.${value}`)}
          </Link>
        ))}
      </nav>
      {sections[tab]()}
    </>
  );
}

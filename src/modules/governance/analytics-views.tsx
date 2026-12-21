import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { AreaLines, Kpi } from "@/components/ui/charts";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { removeReport, saveReport } from "./actions";
import { ExcelButton, PrintButton } from "./client";
import { change, GRAINS, METRIC_KEYS, METRICS, periodLabel, REPORT_PERIODS, type Grain, type Metric } from "./model";
import type { AnalyticsResult, SavedReport } from "./queries";
import type { GovContext } from "./views";

type T = Awaited<ReturnType<typeof getTranslations<"governance">>>;
type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);
const href = (params: Record<string, string>) => `/app/reports?${new URLSearchParams(params).toString()}`;

function formatValue(metric: Metric, value: number, locale: GovContext["locale"]) {
  return METRICS[metric].unit === "usd" ? formatMoney(value, "USD", locale) : formatNumber(value, locale);
}

// Dashboard additions ----------------------------------------------------------------------------------

export async function MoreBlocks({ context, data }: { context: GovContext; data: Json }) {
  const t = await getTranslations("governance");
  const { locale } = context;
  const n = (value: unknown) => (value === null || value === undefined ? "—" : formatNumber(Number(value), locale));
  const branches = list(data.branches);
  const volunteers = obj(data.volunteers);
  const objectives = obj(data.objectives);
  const delayed = list(objectives.delayed_list);
  if (!branches.length && !("volunteers" in data) && !("objectives" in data)) return null;
  return (
    <>
      {branches.length > 1 && (
        <Panel title={t("more.branchesTitle")} description={t("more.branchesBody")}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-body-sm">
              <thead className="text-neutral-600">
                <tr>
                  <th scope="col" className="py-2 font-medium">{t("more.church")}</th>
                  <th scope="col" className="py-2 text-right font-medium">{t("people.members")}</th>
                  <th scope="col" className="py-2 text-right font-medium">{t("more.newMembers")}</th>
                  <th scope="col" className="py-2 text-right font-medium">{t("people.visitors")}</th>
                  <th scope="col" className="py-2 text-right font-medium">{t("attendance.average")}</th>
                  <th scope="col" className="py-2 text-right font-medium">{t("finance.income")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {branches.map((b) => (
                  <tr key={String(b.id)}>
                    <th scope="row" className="py-2 font-medium text-neutral-900">{String(b.name)}</th>
                    <td className="py-2 text-right tabular-nums">{n(b.members)}</td>
                    <td className="py-2 text-right tabular-nums">{n(b.members_new)}</td>
                    <td className="py-2 text-right tabular-nums">{n(b.visitors)}</td>
                    <td className="py-2 text-right tabular-nums">{n(b.attendance)}</td>
                    <td className="py-2 text-right tabular-nums">{b.income_usd === null || b.income_usd === undefined ? "—" : formatMoney(Number(b.income_usd), "USD", locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-caption text-neutral-600">{t("more.dash")}</p>
        </Panel>
      )}
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        {"volunteers" in data && (
          <Panel title={t("more.volunteersTitle")}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label={t("more.assignments")} value={n(volunteers.assignments)} />
              <Kpi label={t("more.volunteers")} value={n(volunteers.people)} />
              <Kpi label={t("more.declined")} value={n(volunteers.declined)} />
              <Kpi label={t("more.profiles")} value={n(volunteers.profiles)} />
            </dl>
          </Panel>
        )}
        {"objectives" in data && (
          <Panel title={t("more.objectivesTitle", { year: Number(objectives.year) })} description={objectives.theme ? t("more.theme", { theme: String(objectives.theme) }) : undefined}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label={t("more.objectives")} value={n(objectives.total)} note={objectives.progress !== null && objectives.progress !== undefined ? t("more.progress", { progress: Number(objectives.progress) }) : undefined} />
              <Kpi label={t("more.achieved")} value={n(objectives.achieved)} tone="good" />
              <Kpi label={t("more.inProgress")} value={n(objectives.in_progress)} />
              <Kpi label={t("more.delayed")} value={n(objectives.delayed)} tone={Number(objectives.delayed) ? "bad" : "neutral"} />
            </dl>
            {delayed.length > 0 && (
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {delayed.map((d, index) => (
                  <li key={index} className="py-2">
                    <span className="font-medium text-neutral-900">{String(d.title)}</span>
                    <span className="block text-neutral-600">{t("more.delayedLine", { ministry: String(d.ministry), date: formatShortDate(String(d.ends_on), locale, "UTC"), progress: Number(d.progress) })}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}

// Analytics --------------------------------------------------------------------------------------------

export interface AnalyticsQuery {
  metric: Metric;
  grain: Grain;
  period: string;
  from: string;
  to: string;
  group: "none" | "branch" | "ministry";
  branchId: string | null;
}

function ResultBlock({ t, context, metric, result, showTable = true }: { t: T; context: GovContext; metric: Metric; result: AnalyticsResult; showTable?: boolean }) {
  const { locale } = context;
  const v = (value: number) => formatValue(metric, value, locale);
  const day = (value: string) => formatShortDate(value, locale, "UTC");
  const prev = change(result.total, result.previous_total);
  const year = change(result.total, result.last_year_total);
  const periods = [...new Set(result.rows.map((row) => row.period))].sort();
  const groups = [...new Map(result.rows.map((row) => [row.group_id ?? "all", row.group_name ?? t("analytics.all")])).entries()];
  const cell = (period: string, group: string) => result.rows.find((row) => row.period === period && (row.group_id ?? "all") === group);
  return (
    <>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi label={result.average ? t("analytics.averageOver") : t("analytics.total")} value={v(result.total)} />
        <Kpi label={t("analytics.previous", { from: day(result.previous.from), to: day(result.previous.to) })} value={v(result.previous_total)}
          note={prev !== null ? t("analytics.change", { change: prev }) : undefined} tone={prev === null ? "neutral" : prev >= 0 ? "good" : "warn"} />
        <Kpi label={t("analytics.lastYear", { from: day(result.last_year.from), to: day(result.last_year.to) })} value={v(result.last_year_total)}
          note={year !== null ? t("analytics.change", { change: year }) : undefined} tone={year === null ? "neutral" : year >= 0 ? "good" : "warn"} />
      </dl>
      {periods.length > 1 && groups.length <= 6 && (
        <AreaLines label={t(`metrics.${metric}.label`)} labels={periods.map((p, index) => (result.grain === "month" && index > 0 && !p.endsWith("-01-01") ? new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${p}T00:00:00Z`)) : periodLabel(p, result.grain as Grain, locale)))}
          series={groups.map(([id, name]) => ({ name, values: periods.map((p) => cell(p, id)?.value ?? 0) }))} format={(n) => formatNumber(n, locale)} />
      )}
      {showTable && (periods.length === 0 ? <p className="text-body-sm text-neutral-600">{t("analytics.noData")}</p> : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-body-sm">
            <thead className="sticky top-0 bg-neutral-0 text-neutral-600">
              <tr>
                <th scope="col" className="py-2 font-medium">{t("analytics.period")}</th>
                {groups.map(([id, name]) => <th key={id} scope="col" className="py-2 text-right font-medium">{name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {periods.map((p) => (
                <tr key={p}>
                  <th scope="row" className="py-1.5 font-medium text-neutral-900">{periodLabel(p, result.grain as Grain, locale)}</th>
                  {groups.map(([id]) => {
                    const c = cell(p, id);
                    return <td key={id} className="py-1.5 text-right tabular-nums" title={c ? t("analytics.facts", { count: c.facts }) : undefined}>{c ? v(c.value) : "—"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}

export function sheetFor(t: T, metric: Metric, result: AnalyticsResult, locale: string) {
  const periods = [...new Set(result.rows.map((row) => row.period))].sort();
  const groups = [...new Map(result.rows.map((row) => [row.group_id ?? "all", row.group_name ?? t("analytics.all")])).entries()];
  return {
    name: t(`metrics.${metric}.label`),
    header: [t("analytics.period"), ...groups.map(([, name]) => name)],
    rows: periods.map((p) => [periodLabel(p, result.grain as Grain, locale), ...groups.map(([id]) => result.rows.find((row) => row.period === p && (row.group_id ?? "all") === id)?.value ?? null)]),
  };
}

export async function AnalyticsView({ context, query, result }: { context: GovContext; query: AnalyticsQuery; result: AnalyticsResult | null }) {
  const t = await getTranslations("governance");
  const { access, locale } = context;
  const available = METRIC_KEYS.filter((m) => access.can(METRICS[m].permission));
  return (
    <>
      <form method="get" action="" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end print:hidden">
        <input type="hidden" name="tab" value="analytics" />
        <Select id="an_metric" name="metric" label={t("analytics.metric")} defaultValue={query.metric}>
          {(available.length ? available : METRIC_KEYS).map((m) => <option key={m} value={m}>{t(`metrics.${m}.label`)}</option>)}
        </Select>
        <Select id="an_grain" name="grain" label={t("analytics.grain")} defaultValue={query.grain}>
          {GRAINS.map((g) => <option key={g} value={g}>{t(`grains.${g}`)}</option>)}
        </Select>
        <Select id="an_period" name="period" label={t("filters.period")} defaultValue={query.period}>
          {REPORT_PERIODS.map((p) => <option key={p} value={p}>{t(`reportPeriods.${p}`)}</option>)}
        </Select>
        <Select id="an_group" name="group" label={t("analytics.group")} defaultValue={query.group}>
          <option value="none">{t("analytics.groups.none")}</option>
          <option value="branch">{t("analytics.groups.branch")}</option>
          {query.metric === "ministry_reports" && <option value="ministry">{t("analytics.groups.ministry")}</option>}
        </Select>
        <Input id="an_from" name="from" type="date" label={t("analytics.from")} helper={t("analytics.customHelper")} defaultValue={query.period === "custom" ? query.from : ""} />
        <Input id="an_to" name="to" type="date" label={t("analytics.to")} defaultValue={query.period === "custom" ? query.to : ""} />
        <Select id="an_branch" name="branch" label={t("filters.church")} defaultValue={query.branchId ?? ""}>
          <option value="">{t("filters.allChurches")}</option>
          {access.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <div><button type="submit" className={buttonClasses("secondary")}>{t("filters.show")}</button></div>
      </form>

      {!result ? <Notice tone="error">{t("failed")}</Notice> : !result.access ? (
        <Notice tone="info">{t("analytics.noAccess")}</Notice>
      ) : (
        <Panel title={t(`metrics.${query.metric}.label`)} description={t("analytics.range", { from: formatShortDate(query.from, locale, "UTC"), to: formatShortDate(query.to, locale, "UTC") })}>
          <ResultBlock t={t} context={context} metric={query.metric} result={result} />
          <div className="flex flex-wrap gap-3 print:hidden">
            <ExcelButton fileName={`${query.metric}-${query.from}-${query.to}.xlsx`} sheets={[sheetFor(t, query.metric, result, locale)]} label={t("analytics.excel")} />
            <PrintButton label={t("analytics.print")} />
          </div>
          <div className="rounded-md bg-neutral-50 p-3 text-body-sm">
            <p className="font-semibold text-neutral-900">{t("analytics.definition")}</p>
            <p className="text-neutral-700">{t(`metrics.${query.metric}.definition`)}</p>
            <p className="text-caption text-neutral-600">{t("analytics.source", { source: t(`metrics.${query.metric}.source`) })}</p>
          </div>
        </Panel>
      )}

      <Panel title={t("analytics.definitionsTitle")} description={t("analytics.definitionsBody")}>
        <dl className="flex flex-col divide-y divide-neutral-200 text-body-sm">
          {METRIC_KEYS.map((m) => (
            <div key={m} className="flex flex-col gap-0.5 py-2">
              <dt className="flex flex-wrap items-center gap-2 font-medium text-neutral-900">
                {t(`metrics.${m}.label`)}
                {!access.can(METRICS[m].permission) && <Badge tone="neutral">{t("analytics.notForYou")}</Badge>}
              </dt>
              <dd className="text-neutral-700">{t(`metrics.${m}.definition`)}</dd>
              <dd className="text-caption text-neutral-600">{t("analytics.source", { source: t(`metrics.${m}.source`) })}</dd>
            </div>
          ))}
        </dl>
        <p className="text-caption text-neutral-600">{t("analytics.excluded")}</p>
      </Panel>
    </>
  );
}

// Report builder ---------------------------------------------------------------------------------------

export async function BuilderView({ context, reports, ministries, selected, results, range }: {
  context: GovContext; reports: SavedReport[]; ministries: { id: string; name: string }[]; selected: SavedReport | null;
  results: { metric: Metric; result: AnalyticsResult | null }[]; range: { from: string; to: string } | null;
}) {
  const t = await getTranslations("governance");
  const { access, locale, formLabels } = context;
  const canBuild = access.can("governance.view") || access.can("governance.manage") || access.can("governance.approve");
  const day = (value: string) => formatShortDate(value, locale, "UTC");

  if (selected && range) {
    const mine = selected.owner_profile_id === access.userId;
    const sheets = results.flatMap(({ metric, result }) => (result?.access ? [sheetFor(t, metric, result, locale)] : []));
    return (
      <>
        <div className="flex flex-wrap gap-3 print:hidden">
          <Link href={href({ tab: "builder" })} className={buttonClasses("secondary")}>{t("builder.back")}</Link>
          <ExcelButton fileName={`${selected.name.replace(/[^\p{L}\p{N} _-]+/gu, "").slice(0, 60) || "rapport"}-${range.from}-${range.to}.xlsx`} sheets={sheets} label={t("analytics.excel")} />
          <PrintButton label={t("analytics.print")} />
        </div>
        <Panel title={selected.name} description={selected.description ?? undefined}>
          <p className="text-body-sm text-neutral-700">
            {t("analytics.range", { from: day(range.from), to: day(range.to) })} · {t(`grains.${selected.grain as "month"}`)} · {t(`analytics.groups.${selected.group_by as "none"}`)}
            {selected.branch_id ? ` · ${access.branches.find((b) => b.id === selected.branch_id)?.name ?? ""}` : ""}
          </p>
          <p className="text-caption text-neutral-600">{t("builder.permissionNote")}</p>
        </Panel>
        {results.map(({ metric, result }) => (
          <Panel key={metric} title={t(`metrics.${metric}.label`)} description={t(`metrics.${metric}.definition`)}>
            {!result ? <Notice tone="error">{t("failed")}</Notice> : !result.access ? <Notice tone="info">{t("analytics.noAccess")}</Notice> : <ResultBlock t={t} context={context} metric={metric} result={result} />}
            <p className="text-caption text-neutral-600">{t("analytics.source", { source: t(`metrics.${metric}.source`) })}</p>
          </Panel>
        ))}
        {mine && (
          <Panel title={t("builder.editTitle")} className="print:hidden">
            <ReportForm t={t} context={context} ministries={ministries} report={selected} />
            <div className="border-t border-neutral-200 pt-4">
              <ActionForm action={removeReport.bind(null, selected.id)} labels={formLabels} submitLabel={t("builder.remove")} variant="secondary" confirm={t("builder.removeConfirm")} redirectTo={href({ tab: "builder" })} connected />
            </div>
          </Panel>
        )}
      </>
    );
  }

  return (
    <>
      <Panel title={t("builder.listTitle")} description={t("builder.listBody")}>
        {reports.length === 0 ? <p className="text-body-sm text-neutral-600">{t("builder.none")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {reports.map((r) => (
              <li key={r.id}>
                <Link href={href({ tab: "builder", report: r.id })} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 hover:bg-neutral-50">
                  <span className="min-w-0">
                    <span className="font-semibold text-neutral-900">{r.name}</span>
                    <span className="block text-body-sm text-neutral-600">{r.metrics.map((m) => (m in METRICS ? t(`metrics.${m as Metric}.label`) : m)).join(", ")}</span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {r.schedule !== "none" && <Badge tone="info">{t(`builder.schedules.${r.schedule as "weekly"}`)}</Badge>}
                    {r.shared ? <Badge tone="success">{t("builder.shared")}</Badge> : <Badge tone="neutral">{t("builder.private")}</Badge>}
                    {r.owner_profile_id !== access.userId && <Badge tone="neutral">{r.owner_name}</Badge>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {canBuild ? (
        <Panel title={t("builder.newTitle")} description={t("builder.newBody")}>
          <ReportForm t={t} context={context} ministries={ministries} />
        </Panel>
      ) : <Notice tone="info">{t("builder.cannotBuild")}</Notice>}
    </>
  );
}

function ReportForm({ t, context, ministries, report }: { t: T; context: GovContext; ministries: { id: string; name: string }[]; report?: SavedReport }) {
  const { access, formLabels } = context;
  const k = report?.id ?? "new";
  return (
    <ActionForm action={saveReport.bind(null, report?.id ?? null)} labels={formLabels} submitLabel={report ? t("docs.save") : t("builder.create")} redirectTo={report ? undefined : href({ tab: "builder", report: "{id}" })} connected>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input id={`rp_name_${k}`} name="name" label={t("builder.name")} defaultValue={report?.name} required maxLength={120} />
        <Input id={`rp_desc_${k}`} name="description" label={t("builder.description")} defaultValue={report?.description ?? ""} maxLength={1000} />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-body-sm font-semibold text-neutral-900">{t("builder.sources")}</legend>
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {METRIC_KEYS.map((m) => (
            <label key={m} className="flex min-h-11 items-center gap-3 text-body-sm text-neutral-900">
              <input type="checkbox" name="metric" value={m} defaultChecked={report?.metrics.includes(m)} className="size-5 accent-[var(--color-brand)]" />
              {t(`metrics.${m}.label`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select id={`rp_period_${k}`} name="period" label={t("filters.period")} defaultValue={report?.period ?? "month"}>
          {REPORT_PERIODS.map((p) => <option key={p} value={p}>{t(`reportPeriods.${p}`)}</option>)}
        </Select>
        <Input id={`rp_from_${k}`} name="date_from" type="date" label={t("analytics.from")} helper={t("analytics.customHelper")} defaultValue={report?.date_from ?? ""} />
        <Input id={`rp_to_${k}`} name="date_to" type="date" label={t("analytics.to")} defaultValue={report?.date_to ?? ""} />
        <Select id={`rp_grain_${k}`} name="grain" label={t("analytics.grain")} defaultValue={report?.grain ?? "month"}>
          {GRAINS.map((g) => <option key={g} value={g}>{t(`grains.${g}`)}</option>)}
        </Select>
        <Select id={`rp_group_${k}`} name="group_by" label={t("analytics.group")} defaultValue={report?.group_by ?? "none"}>
          <option value="none">{t("analytics.groups.none")}</option>
          <option value="branch">{t("analytics.groups.branch")}</option>
          <option value="ministry">{t("analytics.groups.ministryOnly")}</option>
        </Select>
        <Select id={`rp_branch_${k}`} name="branch_id" label={t("filters.church")} defaultValue={report?.branch_id ?? ""}>
          <option value="">{t("filters.allChurches")}</option>
          {access.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <Select id={`rp_ministry_${k}`} name="ministry_id" label={t("builder.ministry")} helper={t("builder.ministryHelper")} defaultValue={report?.ministry_id ?? ""}>
          <option value="">—</option>
          {ministries.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <Select id={`rp_schedule_${k}`} name="schedule" label={t("builder.schedule")} helper={t("builder.scheduleHelper")} defaultValue={report?.schedule ?? "none"}>
          <option value="none">{t("builder.schedules.none")}</option>
          <option value="weekly">{t("builder.schedules.weekly")}</option>
          <option value="monthly">{t("builder.schedules.monthly")}</option>
        </Select>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-body-sm text-neutral-900">
        <input type="checkbox" name="shared" defaultChecked={report?.shared ?? false} className="size-5 accent-[var(--color-brand)]" />
        {t("builder.shareField")}
      </label>
    </ActionForm>
  );
}

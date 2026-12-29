import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { AnalyticsView, BuilderView, MoreBlocks, type AnalyticsQuery } from "@/modules/governance/analytics-views";
import {
  isGrain, isMetric, isPeriod, isReportPeriod, isReportTab, METRIC_KEYS, METRICS, periodRange, REPORT_TABS, reportRange, type Metric, type ReportTab,
} from "@/modules/governance/model";
import { loadDirection, seesDirection } from "@/modules/governance/direction-queries";
import { DirectionView } from "@/modules/governance/direction-view";
import { loadDashboard, loadDashboardMore, loadReports, runAnalytics } from "@/modules/governance/queries";
import { OverviewView, type GovContext } from "@/modules/governance/views";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("governance");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
const id = (value: string | string[] | undefined) => {
  const text = one(value);
  return text && UUID.test(text) ? text : null;
};
const isDate = (value: string | undefined): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));

/** Division 12: the executive dashboard, church analytics and the report builder. The governance tools are under /app/governance. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("governance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const context: GovContext = { access, locale, timeZone: church.timeZone, today, formLabels };
  const tabs = REPORT_TABS.filter((value) => value !== "direction" || seesDirection(access));
  const tab: ReportTab = isReportTab(query.tab) && tabs.includes(query.tab) ? query.tab : tabs[0];

  let body: React.ReactNode;
  if (tab === "direction") {
    const thisYear = Number(today.slice(0, 4));
    const asked = Number(one(query.year));
    const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear + 5 ? asked : thisYear;
    const data = await loadDirection(access, year, today);
    body = data ? await DirectionView({ context, data, year }) : <Notice tone="error">{t("failed")}</Notice>;
  } else if (tab === "overview") {
    const period = isPeriod(query.period) ? query.period : "12m";
    const branchId = id(query.branch);
    const range = periodRange(period, today);
    const [data, more] = await Promise.all([loadDashboard(access, branchId, range.from, range.to), loadDashboardMore(access, branchId, range.from, range.to)]);
    body = data ? (
      <>
        {await OverviewView({ context, data, period, branchId })}
        {await MoreBlocks({ context, data: more })}
      </>
    ) : <Notice tone="error">{t("failed")}</Notice>;
  } else if (tab === "analytics") {
    const available = METRIC_KEYS.filter((m) => access.can(METRICS[m].permission));
    const metric: Metric = isMetric(query.metric) ? query.metric : (available[0] ?? "members_joined");
    const period = isReportPeriod(query.period) ? query.period : "12m";
    const from = one(query.from);
    const to = one(query.to);
    const custom = period === "custom" && isDate(from) && isDate(to) && to >= from && Date.parse(to) - Date.parse(from) <= 1830 * 86_400_000;
    const range = custom ? { from: from!, to: to! } : reportRange(period === "custom" ? "12m" : period, today);
    let grain = isGrain(query.grain) ? query.grain : "month";
    if (grain === "day" && Date.parse(range.to) - Date.parse(range.from) > 92 * 86_400_000) grain = "week";
    const groupRaw = one(query.group);
    const group = groupRaw === "branch" ? "branch" : groupRaw === "ministry" && metric === "ministry_reports" ? "ministry" : "none";
    const q: AnalyticsQuery = { metric, grain, period: custom ? "custom" : period === "custom" ? "12m" : period, from: range.from, to: range.to, group, branchId: id(query.branch) };
    const result = await runAnalytics(access, { metric, grain, from: range.from, to: range.to, group, branchId: q.branchId, ministryId: null });
    body = await AnalyticsView({ context, query: q, result });
  } else {
    const data = await loadReports(access);
    if (!data) body = <NoAccess />;
    else {
      const selected = data.reports.find((r) => r.id === id(query.report)) ?? null;
      let range: { from: string; to: string } | null = null;
      let results: { metric: Metric; result: Awaited<ReturnType<typeof runAnalytics>> }[] = [];
      if (selected) {
        const named = isReportPeriod(selected.period) && selected.period !== "custom" ? selected.period : "month";
        const window = selected.period === "custom" && selected.date_from && selected.date_to ? { from: selected.date_from, to: selected.date_to } : reportRange(named, today);
        range = window;
        const grain = isGrain(selected.grain) ? selected.grain : "month";
        results = await Promise.all(selected.metrics.filter(isMetric).map(async (metric) => ({
          metric,
          result: await runAnalytics(access, { metric, grain, from: window.from, to: window.to, group: selected.group_by, branchId: selected.branch_id, ministryId: selected.ministry_id }),
        })));
      }
      body = await BuilderView({ context, reports: data.reports, ministries: data.ministries, selected, results, range });
    }
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1 print:hidden">
        {tabs.map((value) => (
          <Link key={value} href={`/app/reports?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`reportTabs.${value}`)}
          </Link>
        ))}
      </nav>
      {body}
    </>
  );
}

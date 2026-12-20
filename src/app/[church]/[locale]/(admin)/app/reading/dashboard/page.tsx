import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { StatTile } from "@/components/ui/stat-tile";
import { formatLongDate, formatNumber } from "@/lib/format";
import { loadReadingDashboard } from "@/modules/reading/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reading");
  return { title: t("dashboard.title") };
}

/** Totals of the division. Participation figures only: nothing here measures anybody's spiritual life, and nobody is named. */
export default async function ReadingDashboardPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("reading")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("reading.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const totals = await loadReadingDashboard(access);
  const number = (value: number | undefined) => (value === undefined ? null : formatNumber(Number(value), locale));
  const branchNames = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const peak = Math.max(1, ...(totals?.trend ?? []).map((week) => week.readings));
  const share = (part: number, whole: number) => (whole > 0 ? Math.round((part * 100) / whole) : 0);

  return (
    <>
      <PageHeader
        title={t("dashboard.title")}
        description={t("dashboard.body")}
        actions={
          <Link href="/app/reading" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        }
      />
      <Panel title={t("dashboard.participation")}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
          <StatTile label={t("overview.enrolled")} value={number(totals?.enrolled)} noDataLabel={t("noData")} />
          <StatTile label={t("overview.active")} value={number(totals?.active_7d)} noDataLabel={t("noData")} />
          <StatTile label={t("dashboard.readings30")} value={number(totals?.readings_30d)} noDataLabel={t("noData")} />
          <StatTile label={t("dashboard.completed")} value={number(totals?.completed_plans)} noDataLabel={t("noData")} />
          <StatTile label={t("overview.sharing")} value={number(totals?.sharing)} noDataLabel={t("noData")} />
          <StatTile label={t("dashboard.formation")} value={number(totals?.formation_participants)} noDataLabel={t("noData")} />
        </dl>
        <p className="text-body-sm text-neutral-600">{t("dashboard.note")}</p>
      </Panel>

      <Panel title={t("dashboard.trend")} description={t("dashboard.trendBody")}>
        {!totals || totals.trend.every((week) => week.readings === 0) ? (
          <p className="text-body-sm text-neutral-600">{t("dashboard.noTrend")}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {totals.trend.map((week) => (
              <li key={week.week} className="grid grid-cols-[7rem_1fr] items-center gap-3 md:grid-cols-[11rem_1fr]">
                <span className="text-body-sm text-neutral-600">{formatLongDate(week.week, locale, "UTC").replace(/ \d{4}$/, "")}</span>
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-3 rounded-full bg-brand" style={{ width: `${Math.max(2, Math.round((week.readings * 100) / peak))}%` }} />
                  <span className="shrink-0 text-body-sm text-neutral-900 tabular-nums">{t("dashboard.week", { readings: week.readings, readers: week.readers })}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <Panel title={t("dashboard.plans")}>
        {!totals || totals.plans.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("dashboard.noPlans")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {totals.plans.map((plan) => (
              <li key={plan.plan_id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <Link href={`/app/reading/${plan.plan_id}`} className="text-body font-semibold text-link underline underline-offset-4">
                  {plan.title}
                </Link>
                <span className="text-body-sm text-neutral-600 tabular-nums">{t("dashboard.planLine", { enrolled: plan.enrolled, active: plan.active_7d, share: share(plan.active_7d, plan.enrolled) })}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={t("dashboard.branches")} description={t("dashboard.branchesBody")}>
        {!totals || totals.branches.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noData")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {[...totals.branches]
              .sort((a, b) => (branchNames.get(a.branch_id) ?? "").localeCompare(branchNames.get(b.branch_id) ?? ""))
              .map((branch) => (
                <li key={branch.branch_id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <span className="text-body font-medium text-neutral-900">{branchNames.get(branch.branch_id) ?? t("plans.oneBranch")}</span>
                  <span className="text-body-sm text-neutral-600 tabular-nums">{t("dashboard.planLine", { enrolled: branch.enrolled, active: branch.active_7d, share: share(branch.active_7d, branch.enrolled) })}</span>
                </li>
              ))}
          </ul>
        )}
      </Panel>

      <Panel title={t("dashboard.encouragement")}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3">
          <StatTile label={t("dashboard.personal")} value={number(totals?.messages_personal_30d)} noDataLabel={t("noData")} />
          <StatTile label={t("dashboard.automatic")} value={number(totals?.messages_automatic_30d)} noDataLabel={t("noData")} />
          <StatTile label={t("dashboard.followups")} value={number(totals?.followups_open)} noDataLabel={t("noData")} />
        </dl>
      </Panel>
    </>
  );
}

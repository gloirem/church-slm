import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { dashboardDays, loadDashboard } from "@/modules/members/lifecycle-queries";
import { DASHBOARD_PERIODS } from "@/modules/members/model";

type Props = PageProps<"/[church]/[locale]/app/members/dashboard">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.dashboard");
  return { title: t("title") };
}

const NOW = ["members_active", "members_candidate", "members_inactive", "journeys_open", "journeys_overdue", "applications_pending"] as const;
const PERIOD = ["new_members", "visitors", "journeys_completed", "baptisms", "restorations", "transfers_in"] as const;

/** People figures: the situation today, and what happened over the chosen period, per local church. */
export default async function PeopleDashboardPage({ searchParams }: Props) {
  const [query, church, locale, t, m] = await Promise.all([
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members.dashboard"),
    getTranslations("members"),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{m("list.preview")}</Notice>;

  const days = dashboardDays(Array.isArray(query.days) ? query.days[0] : query.days);
  const { rows, failed } = await loadDashboard(access, days);
  const total = (key: (typeof NOW)[number] | (typeof PERIOD)[number]) => rows.reduce((sum, row) => sum + Number(row[key]), 0);
  const tiles = (keys: readonly ((typeof NOW)[number] | (typeof PERIOD)[number])[]) => (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3">
      {keys.map((key) => (
        <StatTile key={key} label={t(`metrics.${key}`)} value={failed ? null : formatNumber(total(key), locale)} noDataLabel={m("stats.noData")} />
      ))}
    </dl>
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/members" className={buttonClasses("secondary")}>
            {m("profile.back")}
          </Link>
        }
      />
      {failed && <Notice tone="error">{m("list.failedBody")}</Notice>}

      <Panel title={t("today")}>{tiles(NOW)}</Panel>

      <Panel title={t("period", { days })}>
        <nav aria-label={t("choosePeriod")} className="flex flex-wrap gap-2">
          {DASHBOARD_PERIODS.map((option) => (
            <Link
              key={option}
              href={`/app/members/dashboard?days=${option}`}
              aria-current={option === days ? "page" : undefined}
              className={buttonClasses(option === days ? "primary" : "secondary")}
            >
              {t("days", { days: option })}
            </Link>
          ))}
        </nav>
        {tiles(PERIOD)}
      </Panel>

      {rows.length > 1 && (
        <Card className="overflow-x-auto p-4 md:p-6">
          <table className="w-full min-w-[40rem] text-left text-body-sm">
            <caption className="pb-3 text-left text-h3 font-semibold text-neutral-900">{t("byBranch")}</caption>
            <thead>
              <tr className="border-b border-neutral-300 text-neutral-600">
                <th scope="col" className="py-2 pr-3 font-medium">
                  {m("profile.branch")}
                </th>
                {(["members_active", "new_members", "visitors", "journeys_overdue", "baptisms"] as const).map((key) => (
                  <th key={key} scope="col" className="py-2 pr-3 text-right font-medium">
                    {t(`metrics.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.branch_id} className="border-b border-neutral-200">
                  <th scope="row" className="py-2 pr-3 font-medium text-neutral-900">
                    {row.branch_name}
                  </th>
                  {(["members_active", "new_members", "visitors", "journeys_overdue", "baptisms"] as const).map((key) => (
                    <td key={key} className="py-2 pr-3 text-right tabular-nums">
                      {formatNumber(Number(row[key]), locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

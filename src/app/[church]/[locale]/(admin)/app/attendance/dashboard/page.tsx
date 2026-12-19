import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

import { StatTile } from "@/components/ui/stat-tile";
import { loadOperationsDashboard } from "@/modules/operations/queries";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("operations.dashboard");
  return { title: t("title") };
}

/** Operations at a glance: coming services and their teams, recent attendance, tasks, bookings, children. */
export default async function OperationsDashboardPage() {
  const [church, locale, t, o] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("operations.dashboard"), getTranslations("operations")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("attendance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{o("preview")}</Notice>;
  await connection();
  const data = await loadOperationsDashboard(access, todayIn(church.timeZone));
  if (!data) return <Notice tone="error">{o("failed")}</Notice>;
  const n = (value: number) => formatNumber(value, locale);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/attendance" className={buttonClasses("secondary")}>{o("back")}</Link>} />
      <Panel>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
          <StatTile label={t("tasksOpen")} value={n(data.tasksOpen)} context={t("tasksLate", { count: data.tasksLate })} noDataLabel="—" />
          <StatTile label={t("bookingsPending")} value={n(data.bookingsPending)} noDataLabel="—" />
          <StatTile label={t("facilityUse")} value={n(data.bookingsMonth)} context={t("facilityContext", { resources: data.resources, broken: data.outOfService })} noDataLabel="—" />
          <StatTile label={t("children")} value={n(data.childrenMonth)} noDataLabel="—" />
        </dl>
      </Panel>
      <Panel title={t("upcoming")}>
        {data.upcoming.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noUpcoming")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.upcoming.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                  <Link href={`/app/attendance/${row.id}`} className="text-body font-semibold text-link underline underline-offset-4">{row.title}</Link>
                  <p className="text-body-sm text-neutral-600">{[formatLongDate(row.held_on, locale, "UTC"), row.starts_at?.slice(0, 5), row.venue].filter(Boolean).join(" · ")}</p>
                </div>
                <Badge tone={row.open > 0 ? "warning" : row.assigned > 0 && row.confirmed === row.assigned ? "success" : "info"}>
                  {row.assigned === 0 ? t("noTeam") : t("coverage", { confirmed: row.confirmed, assigned: row.assigned })}
                </Badge>
                {row.open > 0 && <Badge tone="warning">{t("substitutes", { count: row.open })}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={t("recent")}>
        {data.recent.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noRecent")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.recent.map((row) => (
              <li key={row.session_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
                <p className="text-body text-neutral-900"><span className="font-medium">{row.title}</span> · {formatLongDate(row.held_on, locale, "UTC")}</p>
                <p className="text-body-sm text-neutral-900 tabular-nums">{t("attendance", { named: Number(row.present), counted: row.counted ?? "—" })}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

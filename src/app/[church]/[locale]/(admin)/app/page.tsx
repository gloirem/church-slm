import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { getCurrentChurch } from "@/lib/tenant/current";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card role="region" aria-labelledby={id} className="flex flex-col gap-4 p-4 md:p-5">
      <h2 id={id} className="eyebrow text-neutral-600">
        {title}
      </h2>
      {children}
    </Card>
  );
}

/**
 * Branch dashboard (doc 03, wireframe 5.4). No data source is connected in
 * Phase 1, so every figure is "no data" and every list is an honest empty state.
 */
export default async function DashboardPage() {
  const [church, t, common] = await Promise.all([
    getCurrentChurch(),
    getTranslations("dashboard"),
    getTranslations("common"),
  ]);
  const noData = common("noData");

  return (
    <>
      <PageHeader title={t("title")} description={church.name} />

      <Panel id="this-week" title={t("thisWeek")}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          <StatTile label={t("attendance")} value={null} noDataLabel={noData} />
          <StatTile label={t("visitors")} value={null} noDataLabel={noData} />
          <StatTile label={t("newMembers")} value={null} noDataLabel={noData} />
        </dl>
        <p className="flex items-center gap-1.5 text-caption font-medium text-neutral-600">
          <Icon name="clock" className="size-3.5" />
          {t("noSync")}
        </p>
      </Panel>

      <Panel id="todo" title={t("todo.title")}>
        <EmptyState title={t("todo.empty")} description={t("todo.emptyBody")} />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel id="attendance-chart" title={t("chart.title")}>
          <EmptyState title={t("chart.empty")} description={t("chart.emptyBody")} />
        </Panel>
        <Panel id="upcoming-events" title={t("events.title")}>
          <EmptyState title={t("events.empty")} />
        </Panel>
      </div>

      <div className="flex flex-col gap-2">
        <Button disabled aria-describedby="record-attendance-hint" className="self-stretch sm:self-start">
          <Icon name="plus" />
          {t("recordAttendance")}
        </Button>
        <p id="record-attendance-hint" className="text-body-sm text-neutral-600">
          {t("recordAttendanceHint")}
        </p>
      </div>
    </>
  );
}

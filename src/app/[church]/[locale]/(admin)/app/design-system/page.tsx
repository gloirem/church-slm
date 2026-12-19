import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge, SyncChip } from "@/components/ui/status-chip";
import { formatLongDate, formatMoney, formatShortDate, formatTime } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("designSystem");
  return { title: t("title") };
}

/** Fixed instant so the reference page renders the same on every build. */
const SAMPLE_INSTANT = "2026-12-19T12:30:00Z";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-4 md:p-5">
      <h2 className="text-h3 font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

/** Internal reference of the design-system components and their states. */
export default async function DesignSystemPage() {
  const [church, locale, t, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("designSystem"),
    getTranslations("common"),
  ]);
  const s = (key: string) => t(`sample.${key}`);

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} />

      <Group title={t("buttons")}>
        <div className="flex flex-wrap gap-3">
          <Button>{s("primary")}</Button>
          <Button variant="secondary">{s("secondary")}</Button>
          <Button variant="ghost">{s("ghost")}</Button>
          <Button variant="danger">{s("danger")}</Button>
          <Button disabled>{s("disabled")}</Button>
          <Button loading>{s("loading")}</Button>
        </div>
      </Group>

      <Group title={t("fields")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Input id="ds-input" label={s("label")} helper={s("helper")} />
          <Input id="ds-input-error" label={s("label")} error={s("error")} defaultValue="abc" />
          <Input id="ds-input-disabled" label={s("label")} optionalLabel={common("optional")} disabled />
          <Select id="ds-select" label={s("label")} defaultValue="1">
            <option value="1">{s("option")} 1</option>
            <option value="2">{s("option")} 2</option>
          </Select>
          <div className="sm:col-span-2">
            <Textarea id="ds-textarea" label={s("label")} helper={s("helper")} />
          </div>
        </div>
      </Group>

      <Group title={t("status")}>
        <div className="flex flex-wrap gap-2">
          <Badge>{s("draft")}</Badge>
          <Badge tone="info" icon="info">
            {s("review")}
          </Badge>
          <Badge tone="brand" icon="check">
            {s("approved")}
          </Badge>
          <Badge tone="success" icon="check">
            {s("published")}
          </Badge>
          <Badge>{s("archived")}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <SyncChip status="pending" label={s("pending")} />
          <SyncChip status="saved" label={s("saved")} />
          <SyncChip status="failed" label={s("failed")} />
        </div>
      </Group>

      <Group title={t("notices")}>
        <Notice tone="info">{s("noticeInfo")}</Notice>
        <Notice tone="success">{s("noticeSuccess")}</Notice>
        <Notice tone="pending">{s("noticePending")}</Notice>
        <Notice tone="error">{s("noticeError")}</Notice>
      </Group>

      <Group title={t("data")}>
        <dl className="grid grid-cols-3 gap-4">
          <StatTile label={s("statLabel")} value="128" noDataLabel={common("noData")} />
          <StatTile label={s("statLabel")} value={null} noDataLabel={common("noData")} />
          <StatTile label={s("statLabel")} value={null} noDataLabel={common("noData")} loading />
        </dl>
        <EmptyState title={s("emptyTitle")} description={s("emptyBody")} />
        <Skeleton className="h-11" />
        <dl className="grid gap-4 text-body-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold">{s("money")}</dt>
            <dd className="tabular-nums">{formatMoney(1250, "USD", locale)}</dd>
            <dd className="tabular-nums">{formatMoney(2500000, "CDF", locale)}</dd>
          </div>
          <div>
            <dt className="font-semibold">{s("dates")}</dt>
            <dd>{formatLongDate(SAMPLE_INSTANT, locale, church.timeZone)}</dd>
            <dd className="tabular-nums">
              {formatShortDate(SAMPLE_INSTANT, locale, church.timeZone)} ·{" "}
              {formatTime(SAMPLE_INSTANT, locale, church.timeZone)}
            </dd>
          </div>
        </dl>
      </Group>
    </>
  );
}

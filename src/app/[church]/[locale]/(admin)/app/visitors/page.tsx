import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { displayName, pageCount } from "@/modules/members/model";
import { daysUntil, FOLLOWUP_STATUSES, parseVisitorQuery, visitorsHref } from "@/modules/visitors/model";
import { loadFollowups, loadStages } from "@/modules/visitors/queries";

type Props = PageProps<"/[church]/[locale]/app/visitors">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("visitors");
  return { title: t("title") };
}

/** Newcomer journeys: figures, filters, one page ordered by what is due first. */
export default async function VisitorsPage({ searchParams }: Props) {
  const [params, church, locale, t] = await Promise.all([
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("visitors"),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;

  const query = parseVisitorQuery(params);
  const [stages, data] = await Promise.all([loadStages(access, locale), loadFollowups(access, query)]);
  const pages = pageCount(data.total);
  const filtered = Boolean(query.search || query.stageId || query.mine || query.status !== "open");
  const today = new Date().toISOString().slice(0, 10);
  const open = Object.values(data.perStage).reduce((sum, value) => sum + value, 0);
  const number = (value: number) => (access.connected && !data.failed ? formatNumber(value, locale) : null);
  const stageOf = (id: string) => stages.find((stage) => stage.id === id);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          access.can("persons.create") && (
            <Link href="/app/visitors/new" className={buttonClasses("primary")}>
              <Icon name="plus" className="size-4" />
              {t("register")}
            </Link>
          )
        }
      />

      <Card className="p-4 md:p-6">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
          <StatTile label={t("stats.open")} value={number(open)} noDataLabel={t("stats.noData")} />
          <StatTile label={t("stats.overdue")} value={number(data.overdue)} noDataLabel={t("stats.noData")} />
          <StatTile label={t("stats.becameMembers")} value={number(data.becameMembers)} noDataLabel={t("stats.noData")} />
          <StatTile label={t("stats.integrated")} value={number(data.outcomes.integrated ?? 0)} noDataLabel={t("stats.noData")} />
        </dl>
      </Card>

      <Card className="p-4 md:p-6">
        <form method="get" role="search" aria-label={t("filters.label")} className="grid items-end gap-4 md:grid-cols-[2fr_1.5fr_1fr_auto]">
          <Input id="q" name="q" type="search" label={t("filters.search")} placeholder={t("filters.searchPlaceholder")} defaultValue={query.search} maxLength={80} />
          <Select id="stage" name="stage" label={t("filters.stage")} defaultValue={query.stageId ?? ""}>
            <option value="">{t("filters.allStages")}</option>
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.order}. {stage.name}
                {data.perStage[stage.id] ? ` (${data.perStage[stage.id]})` : ""}
              </option>
            ))}
          </Select>
          <Select id="status" name="status" label={t("filters.status")} defaultValue={query.status}>
            {FOLLOWUP_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`status.${status}`)}
              </option>
            ))}
          </Select>
          <button type="submit" className={buttonClasses("secondary")}>
            <Icon name="search" className="size-4" />
            {t("filters.apply")}
          </button>
          <label htmlFor="mine" className="flex min-h-11 items-center gap-3 text-body-sm font-medium text-neutral-900 md:col-span-3">
            <input id="mine" name="mine" type="checkbox" value="1" defaultChecked={query.mine} className="size-5 shrink-0 accent-(--brand-primary)" />
            {t("filters.mine")}
          </label>
          {filtered && (
            <Link href="/app/visitors" className="text-body-sm font-medium text-link underline underline-offset-4 md:justify-self-end">
              {t("filters.reset")}
            </Link>
          )}
        </form>
      </Card>

      {!access.connected ? (
        <Notice tone="info">{t("list.preview")}</Notice>
      ) : data.failed ? (
        <Notice tone="error" title={t("list.failed")}>
          {t("list.failedBody")}
        </Notice>
      ) : data.rows.length === 0 ? (
        filtered ? (
          <EmptyState title={t("list.noMatch")} description={t("list.noMatchBody")} />
        ) : (
          <EmptyState
            title={t("list.empty")}
            description={t("list.emptyBody")}
            action={
              access.can("persons.create") && (
                <Link href="/app/visitors/new" className={buttonClasses("primary")}>
                  {t("register")}
                </Link>
              )
            }
          />
        )
      ) : (
        <>
          <p className="text-body-sm font-medium text-neutral-600" role="status">
            {t("list.count", { count: data.total })}
          </p>
          <Card>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.rows.map((row) => {
                const stage = stageOf(row.stage_id);
                const days = row.due_on ? daysUntil(row.due_on, today) : null;
                return (
                  <li key={row.followup_id} className="relative flex flex-col gap-2 px-4 py-4 hover:bg-neutral-50 md:flex-row md:items-center md:gap-6 md:px-6">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <Link
                        href={`/app/visitors/${row.followup_id}`}
                        className="text-body font-semibold text-neutral-900 after:absolute after:inset-0 hover:underline"
                      >
                        {displayName({ firstName: row.first_name, lastName: row.last_name, otherNames: row.other_names })}
                      </Link>
                      <p className="text-body-sm text-neutral-600">
                        {stage ? t("list.stageOf", { order: stage.order, total: stages.length, name: stage.name }) : ""}
                      </p>
                      <p className="truncate text-body-sm text-neutral-600">
                        {[row.phone, t("list.firstVisit", { date: formatLongDate(row.first_visit_on, locale, "UTC") })].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      {row.is_member && (
                        <Badge tone="success" icon="check">
                          {t("list.member")}
                        </Badge>
                      )}
                      {row.status === "open" && !row.assigned_profile_id && <Badge icon="users">{t("list.noLeader")}</Badge>}
                      {row.status !== "open" ? (
                        <Badge icon="offline">{row.outcome ? t(`outcome.${row.outcome as "other"}`) : t(`status.${row.status as "closed"}`)}</Badge>
                      ) : days === null ? null : days < 0 ? (
                        <Badge tone="warning" icon="clock">
                          {t("list.dueSince", { days: -days })}
                        </Badge>
                      ) : (
                        <Badge tone="info" icon="clock">
                          {days === 0 ? t("list.dueToday") : t("list.dueIn", { days })}
                        </Badge>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
          {pages > 1 && (
            <nav aria-label={t("list.pager")} className="flex flex-wrap items-center justify-between gap-3">
              {query.page > 1 ? (
                <Link href={visitorsHref(query, query.page - 1)} className={buttonClasses("secondary")}>
                  {t("list.previous")}
                </Link>
              ) : (
                <span />
              )}
              <p className="text-body-sm font-medium text-neutral-600">{t("list.page", { page: query.page, pages })}</p>
              {query.page < pages ? (
                <Link href={visitorsHref(query, query.page + 1)} className={buttonClasses("secondary")}>
                  {t("list.next")}
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}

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
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { canExport } from "@/modules/members/lifecycle-queries";
import { directoryHref, displayName, MEMBER_STATUSES, pageCount, parseDirectoryQuery } from "@/modules/members/model";
import { loadDirectory } from "@/modules/members/queries";
import { getMemberStatusLabels, MemberStatusChip } from "@/modules/members/ui";

type Props = PageProps<"/[church]/[locale]/app/members">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members");
  return { title: t("title") };
}

/** The membership register: counts, filters, one alphabetical page of members. */
export default async function MembersPage({ searchParams }: Props) {
  const [params, church, locale, t, h, statusLabels] = await Promise.all([
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members"),
    getTranslations("households"),
    getMemberStatusLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;

  const query = parseDirectoryQuery(params);
  const [directory, exportable] = await Promise.all([loadDirectory(access, query), canExport(access)]);
  const pages = pageCount(directory.total);
  const filtered = Boolean(query.search || query.status || query.branchId || query.archived || query.joinedFrom || query.joinedTo);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Link href="/app/members/households" className={buttonClasses("secondary")}>
              <Icon name="users" className="size-4" />
              {h("link")}
            </Link>
            {access.can("persons.create") && (
              <Link href="/app/members/new" className={buttonClasses("primary")}>
                <Icon name="plus" className="size-4" />
                {t("register")}
              </Link>
            )}
          </>
        }
      />

      <nav aria-label={t("tools.label")} className="flex flex-wrap gap-2">
        <Link href="/app/members/dashboard" className={buttonClasses("secondary")}>
          {t("tools.dashboard")}
        </Link>
        <Link href="/app/members/applications" className={buttonClasses("secondary")}>
          {t("tools.applications")}
        </Link>
        {access.can("persons.create") && (
          <Link href="/app/members/import" className={buttonClasses("secondary")}>
            {t("tools.import")}
          </Link>
        )}
        {access.can("persons.create") && (
          <Link href="/app/import" className={buttonClasses("secondary")}>
            {t("tools.v75")}
          </Link>
        )}
        <Link href="/app/members/fields" className={buttonClasses("secondary")}>
          {t("tools.fields")}
        </Link>
        {exportable && access.connected && (
          // A plain link: the answer is a file, not a page.
          <a href={localizePath(locale, directoryHref({ ...query, archived: false }, 1, "/app/members/export"))} className={buttonClasses("secondary")}>
            {filtered ? t("tools.exportFiltered") : t("tools.export")}
          </a>
        )}
      </nav>

      <Card className="p-4 md:p-6">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-5">
          {MEMBER_STATUSES.map((status) => (
            <StatTile
              key={status}
              label={statusLabels[status]}
              value={directory.counts ? formatNumber(directory.counts[status], locale) : null}
              noDataLabel={t("stats.noData")}
            />
          ))}
        </dl>
      </Card>

      <Card className="p-4 md:p-6">
        {/* A plain GET form: the filters live in the address, so a filtered register can be bookmarked and shared. */}
        <form method="get" role="search" aria-label={t("filters.label")} className="grid items-end gap-4 md:grid-cols-[2fr_1fr_1fr_auto]">
          <Input id="q" name="q" type="search" label={t("filters.search")} placeholder={t("filters.searchPlaceholder")} defaultValue={query.search} maxLength={80} />
          <Select id="status" name="status" label={t("filters.status")} defaultValue={query.status ?? ""}>
            <option value="">{t("filters.allStatuses")}</option>
            {MEMBER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </Select>
          {access.branches.length > 1 ? (
            <Select id="branch" name="branch" label={t("filters.branch")} defaultValue={query.branchId ?? ""}>
              <option value="">{t("filters.allBranches")}</option>
              {access.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
          ) : (
            <span className="hidden md:block" />
          )}
          <button type="submit" className={buttonClasses("secondary")}>
            <Icon name="search" className="size-4" />
            {t("filters.apply")}
          </button>
          <Input id="from" name="from" type="date" label={t("filters.joinedFrom")} defaultValue={query.joinedFrom ?? ""} />
          <Input id="to" name="to" type="date" label={t("filters.joinedTo")} defaultValue={query.joinedTo ?? ""} />
          <span className="hidden md:col-span-2 md:block" />
          <label htmlFor="archived" className="flex min-h-11 items-center gap-3 text-body-sm font-medium text-neutral-900 md:col-span-3">
            <input id="archived" name="archived" type="checkbox" value="1" defaultChecked={query.archived} className="size-5 shrink-0 accent-(--brand-primary)" />
            {t("filters.archived")}
          </label>
          {filtered && (
            <Link href="/app/members" className="text-body-sm font-medium text-link underline underline-offset-4 md:justify-self-end">
              {t("filters.reset")}
            </Link>
          )}
        </form>
      </Card>

      {!access.connected ? (
        <Notice tone="info">{t("list.preview")}</Notice>
      ) : directory.failed ? (
        <Notice tone="error" title={t("list.failed")}>
          {t("list.failedBody")}
        </Notice>
      ) : directory.rows.length === 0 ? (
        filtered ? (
          <EmptyState title={t("list.noMatch")} description={t("list.noMatchBody")} />
        ) : (
          <EmptyState
            title={t("list.empty")}
            description={t("list.emptyBody")}
            action={
              access.can("persons.create") && (
                <Link href="/app/members/new" className={buttonClasses("primary")}>
                  {t("register")}
                </Link>
              )
            }
          />
        )
      ) : (
        <>
          <p className="text-body-sm font-medium text-neutral-600" role="status">
            {t("list.count", { count: directory.total })}
          </p>
          <Card>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {directory.rows.map((row) => (
                <li key={row.memberId} className="relative flex flex-col gap-2 px-4 py-4 hover:bg-neutral-50 md:flex-row md:items-center md:gap-6 md:px-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/app/members/${row.memberId}`}
                      className="text-body font-semibold text-neutral-900 after:absolute after:inset-0 hover:underline"
                    >
                      {displayName(row)}
                    </Link>
                    <p className="truncate text-body-sm text-neutral-600">
                      {[row.memberNumber, row.branchName, row.phone].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {row.archivedAt && <Badge icon="file">{t("list.archived")}</Badge>}
                    <MemberStatusChip status={row.status} label={statusLabels[row.status]} />
                    {row.joinedOn && (
                      <span className="text-caption font-medium text-neutral-600">
                        {t("list.since", { date: formatLongDate(row.joinedOn, locale, "UTC") })}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          {pages > 1 && (
            <nav aria-label={t("list.pager")} className="flex flex-wrap items-center justify-between gap-3">
              {query.page > 1 ? (
                <Link href={directoryHref(query, query.page - 1)} className={buttonClasses("secondary")}>
                  {t("list.previous")}
                </Link>
              ) : (
                <span />
              )}
              <p className="text-body-sm font-medium text-neutral-600">{t("list.page", { page: query.page, pages })}</p>
              {query.page < pages ? (
                <Link href={directoryHref(query, query.page + 1)} className={buttonClasses("secondary")}>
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

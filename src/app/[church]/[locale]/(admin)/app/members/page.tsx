import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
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
import { canExport } from "@/modules/members/lifecycle-queries";
import { DirectoryFilters } from "@/modules/members/directory-filters";
import { directoryHref, displayName, groupOfField, isFiltered, isFilterField, isWorkSituation, MEMBER_STATUSES, pageCount, parseDirectoryQuery, WORK_KEYS, WORK_SITUATIONS } from "@/modules/members/model";
import { activeFilters } from "@/modules/members/filter-labels";
import { countIncomplete, loadDepartmentNames, loadDirectory, loadExtraFields, loadPeopleTotals, photoLinks } from "@/modules/members/queries";
import { ageOn } from "@/modules/members/age";
import { getMemberStatusLabels, MemberStatusChip } from "@/modules/members/ui";

const isWorkField = (key: string): key is (typeof WORK_KEYS)[number] => (WORK_KEYS as readonly string[]).includes(key);

type Props = PageProps<"/[church]/[locale]/app/members">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members");
  return { title: t("title") };
}

/** The membership register: counts, filters, one alphabetical page of members. */
export default async function MembersPage({ searchParams }: Props) {
  const [params, church, locale, t, h, w, statusLabels] = await Promise.all([
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members"),
    getTranslations("households"),
    getTranslations("members.work"),
    getMemberStatusLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;

  const query = parseDirectoryQuery(params);
  const [directory, exportable, totals, extraFields, departments, toComplete] = await Promise.all([
    loadDirectory(access, query),
    canExport(access),
    loadPeopleTotals(access),
    loadExtraFields(access, locale),
    loadDepartmentNames(access),
    countIncomplete(access),
  ]);
  const photos = await photoLinks(access, directory.rows.map((row) => row.photoPath));
  const pages = pageCount(directory.total);
  const filtered = isFiltered(query);
  const fieldLabel = (key: string, label: string) => (isWorkField(key) ? t(`filters.fields.${key}`) : label || key);
  const filterFields = extraFields.filter((field) => isFilterField(field.key)).map((field) => ({
    key: field.key,
    label: fieldLabel(field.key, field.label),
    group: groupOfField(field.key),
    answers: field.key === "situation_pro" ? WORK_SITUATIONS.map((value) => ({ value, label: w(`situations.${value}`) })) : field.answers.map((value) => ({ value, label: value })),
  }));
  const active = activeFilters(query, {
    status: statusLabels,
    branches: access.branches,
    fields: filterFields,
    text: { search: t("filters.search"), male: t("filters.male"), female: t("filters.female"), ageMin: t("filters.ageMin"), ageMax: t("filters.ageMax"), from: t("filters.joinedFrom"), to: t("filters.joinedTo"), archived: t("filters.archived"), incomplete: t("filters.incomplete"), complete: t("filters.complete"), noDepartment: t("filters.noDepartment") },
    departments,
    date: (value) => formatLongDate(value, locale, "UTC"),
  });
  const situationLabel = (value: string | undefined) => (isWorkSituation(value) ? w(`situations.${value}`) : null);
  const membersTotal = directory.counts ? Object.values(directory.counts).reduce((sum, value) => sum + value, 0) : null;
  const today = new Date().toISOString().slice(0, 10);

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
        <Link href="/app/members/extractions" className={buttonClasses("primary")}>
          <Icon name="list" className="size-4" />
          {t("tools.extractions")}
        </Link>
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
        <Link href="/app/members/cards" className={buttonClasses("secondary")}>
          {t("tools.cards")}
        </Link>
        <Link href="/app/members/fields" className={buttonClasses("secondary")}>
          {t("tools.fields")}
        </Link>
        {access.can("persons.edit") && access.can("persons.archive") && (
          <Link href="/app/members/duplicates" className={buttonClasses("secondary")}>
            {t("tools.duplicates")}
          </Link>
        )}
        {exportable && access.connected && (
          <Link href={directoryHref({ ...query, archived: false }, 1, "/app/members/excel")} className={buttonClasses("secondary")}>
            <Icon name="file" className="size-4" />
            {filtered ? t("tools.exportFiltered") : t("tools.export")}
          </Link>
        )}
      </nav>

      <Card className="flex flex-col gap-5 p-4 md:p-6">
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
        {totals && (
          <div className="flex flex-col gap-3 border-t border-neutral-200 pt-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {(
                [
                  ["members", membersTotal, "/app/members"],
                  ["visitors", totals.visitors, "/app/visitors"],
                  ["children", totals.children, "/app/members/households"],
                  ["households", totals.households, "/app/members/households"],
                ] as const
              ).map(([key, value, href]) => (
                <Link key={key} href={href} className="rounded-2xl bg-neutral-50 px-4 py-3 hover:bg-brand-soft">
                  <span className="block text-caption font-medium text-neutral-600">{t(`stats.people.${key}`)}</span>
                  <span className="block font-display text-h3 font-bold text-neutral-900">{value === null ? "—" : formatNumber(value, locale)}</span>
                </Link>
              ))}
            </div>
            {toComplete !== null && toComplete > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-warning-soft px-4 py-3 text-body-sm text-neutral-900">
                <Icon name="alert" className="size-4 shrink-0 text-warning-ink" />
                <span>{t("incomplete.count", { count: toComplete })}</span>
                <Link href="/app/members?records=incomplete" className="font-semibold text-link underline underline-offset-4">{t("incomplete.see")}</Link>
              </p>
            )}
            {membersTotal !== null && totals.visitors !== null && (
              <p className="text-body-sm text-neutral-600">
                {t("stats.people.explain", { members: membersTotal, visitors: totals.visitors, total: membersTotal + totals.visitors, children: totals.children ?? 0 })}
              </p>
            )}
          </div>
        )}
      </Card>

      <Card className="p-4 md:p-6">
        <DirectoryFilters
          values={{
            q: query.search,
            status: query.status ?? "",
            branch: query.branchId ?? "",
            gender: query.gender ?? "",
            agemin: query.ageMin === null ? "" : String(query.ageMin),
            agemax: query.ageMax === null ? "" : String(query.ageMax),
            fields: query.fields,
            from: query.joinedFrom ?? "",
            to: query.joinedTo ?? "",
            archived: query.archived,
            records: query.records ?? "",
            department: query.department ?? "",
          }}
          departments={departments}
          statuses={MEMBER_STATUSES.map((status) => ({ value: status, label: statusLabels[status] }))}
          branches={access.branches}
          fields={filterFields}
          active={active}
          labels={{
            label: t("filters.label"), search: t("filters.search"), searchPlaceholder: t("filters.searchPlaceholder"), searchHint: t("filters.searchHint"),
            status: t("filters.status"), allStatuses: t("filters.allStatuses"), branch: t("filters.branch"), allBranches: t("filters.allBranches"),
            gender: t("filters.gender"), allGenders: t("filters.allGenders"), male: t("filters.male"), female: t("filters.female"),
            ageMin: t("filters.ageMin"), ageMax: t("filters.ageMax"), any: t("filters.any"), combine: t("filters.combine"), active: t("filters.active"), remove: t("filters.remove"),
            groups: { person: t("filters.groups.person"), work: t("filters.groups.work"), family: t("filters.groups.family"), address: t("filters.groups.address"), church: t("filters.groups.church"), other: t("filters.groups.other") },
            joinedFrom: t("filters.joinedFrom"), joinedTo: t("filters.joinedTo"), archived: t("filters.archived"), records: t("filters.records"), allRecords: t("filters.allRecords"), incomplete: t("filters.incomplete"), complete: t("filters.complete"),
            department: t("filters.department"), allDepartments: t("filters.allDepartments"), noDepartment: t("filters.noDepartment"), apply: t("filters.apply"),
            more: t("filters.more"), reset: t("filters.reset"), searching: t("filters.searching"),
          }}
        />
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
                  <span aria-hidden className="hidden size-11 shrink-0 overflow-hidden rounded-full bg-brand-soft text-center font-display text-body font-bold leading-[2.75rem] text-brand md:block">
                    {row.photoPath && photos[row.photoPath] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived private link
                      <img src={photos[row.photoPath]} alt="" className="size-full object-cover" />
                    ) : (
                      `${row.lastName.charAt(0)}${row.firstName.charAt(0)}`.toUpperCase()
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/app/members/${row.memberId}`}
                      className="text-body font-semibold text-neutral-900 after:absolute after:inset-0 hover:underline"
                    >
                      {displayName(row)}
                    </Link>
                    <p className="truncate text-body-sm text-neutral-600">
                      {[row.memberNumber, row.branchName, row.phone, row.dateOfBirth ? t("list.age", { count: ageOn(row.dateOfBirth, today) }) : null].filter(Boolean).join(" · ")}
                    </p>
                    {(row.householdName || row.extra?.situation_pro || row.extra?.activite || row.extra?.qualification || row.extra?.niveau_etudes || row.extra?.profession) && (
                      <p className="relative z-10 flex flex-wrap gap-x-3 gap-y-1 text-caption text-neutral-600">
                        {row.householdName && row.householdId && (
                          <Link href={`/app/members/households/${row.householdId}`} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                            <Icon name="home" className="size-3.5" />
                            {row.householdName}
                          </Link>
                        )}
                        {[situationLabel(row.extra?.situation_pro), row.extra?.profession, row.extra?.activite, row.extra?.qualification, row.extra?.niveau_etudes].filter(Boolean).map((value) => (
                          <span key={value}>{value}</span>
                        ))}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {row.missing && row.missing.length > 0 && (
                      <Badge tone="warning" icon="alert">
                        {t("incomplete.missing", { list: row.missing.map((key) => t(`incomplete.details.${key as "phone"}`)).join(", ") })}
                      </Badge>
                    )}
                    {row.archivedAt && <Badge icon="file">{t("list.archived")}</Badge>}
                    <MemberStatusChip status={row.status} label={statusLabels[row.status]} />
                    {row.joinedOn && (
                      <span className="text-caption font-medium text-neutral-600">
                        {t("list.since", { date: formatLongDate(row.joinedOn, locale, "UTC") })}
                      </span>
                    )}
                    <Link href={`/app/members/cards?ids=${row.memberId}`} className={buttonClasses("secondary", "relative z-10 min-h-9 px-3 py-1 text-body-sm")}>
                      {row.photoPath ? t("photo.card") : t("photo.short")}
                    </Link>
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

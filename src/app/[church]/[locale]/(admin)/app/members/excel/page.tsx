import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { EXPORT_GROUPS, EXPORT_PRESETS, exportColumns, type ExportPreset } from "@/modules/members/export-columns";
import { ExportForm } from "@/modules/members/export-form";
import { activeFilters } from "@/modules/members/filter-labels";
import { canExport } from "@/modules/members/lifecycle-queries";
import { directoryHref, isWorkSituation, parseDirectoryQuery } from "@/modules/members/model";
import { loadDepartmentNames, loadDirectory, loadExtraFields } from "@/modules/members/queries";
import { getMemberStatusLabels } from "@/modules/members/ui";

type Props = PageProps<"/[church]/[locale]/app/members/excel">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.excel");
  return { title: t("title") };
}

/** Choose the columns of the Excel file; the people are those of the register's current filters. */
export default async function MembersExcelPage({ searchParams }: Props) {
  const [params, church, locale, t, m, statusLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("members.excel"), getTranslations("members"), getMemberStatusLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view") || (access.connected && !(await canExport(access)))) return <NoAccess />;

  const query = { ...parseDirectoryQuery(params), archived: false, page: 1 };
  const [directory, fields, departments] = await Promise.all([loadDirectory(access, query), loadExtraFields(access, locale, false), query.department ? loadDepartmentNames(access) : []]);
  const label = (key: string) => {
    if (!key.startsWith("f_")) return t(`columns.${key as "phone"}`);
    return fields.find((field) => field.key === key.slice(2))?.label ?? m(`filters.fields.${key.slice(2) as "profession"}`);
  };
  const columns = exportColumns(fields.map((field) => field.key));
  const available = new Set(columns.map((column) => column.key));
  const back = directoryHref(query, 1);
  const filters = [...new URLSearchParams(back.split("?")[1] ?? "")] as [string, string][];
  const active = activeFilters(query, {
    status: statusLabels,
    branches: access.branches,
    fields: fields.map((field) => ({ key: field.key, label: field.label, answers: [] })).concat(
      ["situation_pro", "profession", "activite"].filter((key) => !fields.some((field) => field.key === key)).map((key) => ({ key, label: m(`filters.fields.${key as "profession"}`), answers: [] })),
    ),
    text: { search: m("filters.search"), male: m("filters.male"), female: m("filters.female"), ageMin: m("filters.ageMin"), ageMax: m("filters.ageMax"), from: m("filters.joinedFrom"), to: m("filters.joinedTo"), archived: m("filters.archived"), incomplete: m("filters.incomplete"), complete: m("filters.complete"), noDepartment: m("filters.noDepartment") },
    departments,
    date: (value) => formatLongDate(value, locale, "UTC"),
  }).map((filter) => {
    const situation = query.fields.situation_pro?.replace(/^=/, "");
    return filter.name === "f_situation_pro" && isWorkSituation(situation) ? m(`work.situations.${situation}`) : filter.label;
  });

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href={back} className={buttonClasses("secondary")}>{t("back")}</Link>} />
      <Card className="flex flex-col gap-2 p-4 md:p-6">
        <p className="text-body font-semibold text-neutral-900">{t("people", { count: directory.total })}</p>
        <p className="text-body-sm text-neutral-600">{active.length > 0 ? `${t("filtered")} ${active.join(" · ")}` : t("everyone")}</p>
      </Card>
      <Card className="p-4 md:p-6">
        <ExportForm
          action={localizePath(locale, "/app/members/export")}
          filters={filters}
          groups={EXPORT_GROUPS.map((group) => ({
            key: group,
            label: t(`groups.${group}`),
            columns: columns.filter((column) => column.group === group).map((column) => ({ key: column.key, label: label(column.key) })),
          })).filter((group) => group.columns.length > 0)}
          presets={(Object.keys(EXPORT_PRESETS) as ExportPreset[]).map((key) => ({ key, label: t(`presets.${key}`), columns: EXPORT_PRESETS[key].filter((column) => available.has(column)) }))}
          labels={{ presets: t("presets.label"), all: t("presets.all"), nothing: t("presets.nothing"), last: t("presets.last"), chosen: t("chosen"), download: t("download"), none: t("none") }}
        />
      </Card>
      <Notice tone="info">{t("privacy")}</Notice>
    </>
  );
}

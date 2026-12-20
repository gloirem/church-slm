import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatNumber, formatShortDate, formatTime } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { PAGE_SIZE } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadFinanceAudit } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("audit.title") };
}

const TABLES = ["fin_entries", "fin_requests", "fin_collections", "fin_recurring_items", "fin_budget_lines", "fin_projects", "fin_pledges", "fin_accounts", "fin_exchange_rates", "fin_settings", "fin_closings", "fin_counts"] as const;
const SHOWN = ["reference", "subject", "label", "name", "pledger_name", "category", "line_key", "amount", "currency", "status", "entry_date", "month", "counted", "expected", "step", "active", "progress"];

/** Who changed what in the finance records, and when. The trail itself cannot be edited or deleted. */
export default async function FinanceAuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view") || !access.can("audit.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const page = Math.max(1, Math.min(2000, Number(typeof query.page === "string" ? query.page : "1") || 1));
  const { rows, total } = await loadFinanceAudit(access, page);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const describe = (row: (typeof rows)[number]) => {
    const values = (row.new_values ?? row.old_values ?? {}) as Record<string, unknown>;
    const keys = row.action === "UPDATE" && row.changed_columns ? row.changed_columns.filter((key) => SHOWN.includes(key)) : SHOWN.filter((key) => values[key] !== undefined && values[key] !== null);
    const parts = keys.slice(0, 5).map((key) => String(values[key]));
    const anchor = ["reference", "subject", "label", "name", "category"].map((key) => values[key]).find((value) => typeof value === "string" && value);
    return [row.action === "UPDATE" && anchor ? String(anchor) : null, ...parts].filter(Boolean).join(" · ");
  };

  return (
    <>
      <PageHeader title={t("audit.title")} description={t("audit.body")} />
      <FinanceNav current="audit" access={access} />
      <Panel>
        {rows.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("audit.none")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-body-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("audit.when")}</th>
                  <th className="px-3 py-2 font-medium">{t("audit.who")}</th>
                  <th className="px-3 py-2 font-medium">{t("audit.what")}</th>
                  <th className="py-2 pl-3 font-medium">{t("audit.detail")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const table = (TABLES as readonly string[]).includes(row.table_name) ? (row.table_name as (typeof TABLES)[number]) : "fin_entries";
                  const action = row.action === "INSERT" ? "insert" : row.action === "DELETE" ? "delete" : "update";
                  return (
                    <tr key={row.id} className="border-b border-neutral-200 align-top last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap text-neutral-600 tabular-nums">
                        {formatShortDate(row.occurred_at, locale, church.timeZone)} {formatTime(row.occurred_at, locale, church.timeZone)}
                      </td>
                      <td className="px-3 py-2 text-neutral-900">{row.actor_name ?? t("audit.system")}</td>
                      <td className="px-3 py-2 font-medium text-neutral-900">
                        {t(`audit.actions.${action}`)} · {t(`audit.tables.${table}`)}
                      </td>
                      <td className="max-w-md py-2 pl-3 break-words text-neutral-700">{describe(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 text-body-sm text-neutral-600">
          <span>{t("entries.page", { page: formatNumber(page, locale), pages: formatNumber(pages, locale) })}</span>
          <span className="flex gap-2">
            {page > 1 && (
              <Link href={`/app/finance/audit?page=${page - 1}`} className={buttonClasses("secondary", "min-h-9 px-3 py-1")}>
                {t("entries.previous")}
              </Link>
            )}
            {page < pages && (
              <Link href={`/app/finance/audit?page=${page + 1}`} className={buttonClasses("secondary", "min-h-9 px-3 py-1")}>
                {t("entries.next")}
              </Link>
            )}
          </span>
        </div>
      </Panel>
    </>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { BarPairs, Donut, HBars, Kpi } from "@/components/ui/charts";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { formatLongDate, formatMoney, formatMonthYear, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { isRubric, topSlices, type ReportEntry } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { PrintButton } from "@/modules/finance/print-button";
import { loadFinanceDashboard, loadFinanceReport } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("reports.title") };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The report for any period: summary, month by month, income and expenses, the ten largest expenses, expenses without justification. Prints to paper or PDF. */
export default async function FinanceReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const from = typeof query.from === "string" && DATE.test(query.from) ? query.from : `${today.slice(0, 4)}-01-01`;
  const to = typeof query.to === "string" && DATE.test(query.to) && query.to >= from ? query.to : today;
  const [summary, report] = await Promise.all([loadFinanceDashboard(access, from, to), loadFinanceReport(access, from, to)]);
  if (!summary || !report) return <NoAccess />;
  const usd = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const short = (value: number) => formatNumber(Math.round(value), locale);
  const result = summary.income_usd - summary.expense_usd;
  const rubric = (key: string | null) => (key && isRubric(key) ? t(`rubrics.${key}`) : t("record.noRubric"));
  const entries = (rows: ReportEntry[]) => (
    <div>
      <table className="w-full table-fixed text-body-sm">
        <colgroup>
          <col className="w-24" />
          <col />
          <col className="w-32" />
        </colgroup>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-neutral-200 align-top last:border-0">
              <td className="py-2 pr-3 whitespace-nowrap text-neutral-600 tabular-nums">{formatShortDate(row.entry_date, locale, "UTC")}</td>
              <td className="px-3 py-2">
                <span className="font-medium text-neutral-900">{rubric(row.rubric)}</span>
                {row.note && <span className="block text-caption break-words text-neutral-600">{row.note}</span>}
              </td>
              <td className="py-2 pl-3 text-right font-semibold whitespace-nowrap tabular-nums">
                {formatMoney(Number(row.amount), row.currency === "CDF" ? "CDF" : "USD", locale)}
                {row.currency === "CDF" && <span className="block text-caption font-normal text-neutral-600">≈ {usd(Number(row.usd))}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHeader title={t("reports.title")} description={t("reports.period", { from: formatLongDate(from, locale, "UTC"), to: formatLongDate(to, locale, "UTC") })} actions={<PrintButton label={t("reports.print")} />} />
      <div className="print:hidden">
        <FinanceNav current="reports" access={access} />
      </div>
      <form method="get" className="flex flex-wrap items-end gap-3 print:hidden">
        <Input id="from" name="from" type="date" label={t("reports.from")} defaultValue={from} required />
        <Input id="to" name="to" type="date" label={t("reports.to")} defaultValue={to} max={today} required />
        <button type="submit" className={buttonClasses("primary")}>
          {t("reports.show")}
        </button>
      </form>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi label={t("kpi.income")} value={usd(summary.income_usd)} />
        <Kpi label={t("kpi.expense")} value={usd(summary.expense_usd)} />
        <Kpi label={t("kpi.result")} value={usd(result)} note={result >= 0 ? t("kpi.surplus") : t("kpi.deficit")} tone={result >= 0 ? "good" : "bad"} />
        <Kpi label={t("kpi.cash")} value={usd(summary.cash_usd)} note={t("reports.cashToday")} />
        <Kpi label={t("kpi.unjustified")} value={usd(summary.unjustified_usd)} note={t("reports.unjustifiedCount", { count: report.unjustified_count })} tone={report.unjustified_count > 0 ? "warn" : "good"} />
      </dl>

      <Panel title={t("reports.months")}>
        {report.months.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
        ) : (
          <>
            <BarPairs label={t("reports.months")} names={[t("income"), t("expense")]} format={short} data={report.months.map((month) => ({ label: formatMonthYear(month.month, locale).slice(0, 3), a: Number(month.income), b: Number(month.expense) }))} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-body-sm tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                    <th className="py-2 pr-3 font-medium">{t("entries.month")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("income")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("expense")}</th>
                    <th className="py-2 pl-3 text-right font-medium">{t("kpi.result")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.months.map((month) => (
                    <tr key={month.month} className="border-b border-neutral-200 last:border-0">
                      <td className="py-2 pr-3 font-medium text-neutral-900">{formatMonthYear(month.month, locale)}</td>
                      <td className="px-3 py-2 text-right">{short(Number(month.income))}</td>
                      <td className="px-3 py-2 text-right">{short(Number(month.expense))}</td>
                      <td className={`py-2 pl-3 text-right font-semibold ${Number(month.income) - Number(month.expense) < 0 ? "text-danger-ink" : "text-success-ink"}`}>{short(Number(month.income) - Number(month.expense))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("charts.income")}>
          {summary.income_by_category.length === 0 ? <p className="text-body-sm text-neutral-600">{t("noEntries")}</p> : <Donut label={t("charts.income")} format={short} slices={topSlices(summary.income_by_category.map((row) => ({ label: row.label, value: Number(row.usd) })), 5, t("other"))} />}
        </Panel>
        <Panel title={t("charts.expenses")}>
          {summary.expense_by_rubric.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
          ) : (
            <HBars format={(value) => usd(value)} rows={summary.expense_by_rubric.map((row) => ({ label: rubric(row.label), value: Number(row.usd), hint: summary.expense_usd > 0 ? `${Math.round((Number(row.usd) * 100) / summary.expense_usd)} %` : undefined }))} />
          )}
        </Panel>
        <Panel title={t("reports.top")}>{report.top_expenses.length === 0 ? <p className="text-body-sm text-neutral-600">{t("noEntries")}</p> : entries(report.top_expenses)}</Panel>
        <Panel title={t("reports.unjustified")} description={report.unjustified_count > report.unjustified.length ? t("reports.unjustifiedMore", { shown: report.unjustified.length, count: report.unjustified_count }) : undefined}>
          {report.unjustified.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("reports.unjustifiedNone")}</p>
          ) : (
            <>
              {entries(report.unjustified.slice(0, 10))}
              {report.unjustified.length > 10 && (
                <details>
                  <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link print:hidden">{t("reports.unjustifiedRest", { count: report.unjustified.length - 10 })}</summary>
                  {entries(report.unjustified.slice(10))}
                </details>
              )}
            </>
          )}
        </Panel>
      </div>
      {report.by_branch.length > 1 && (
        <Panel title={t("reports.byBranch")} description={t("reports.byBranchBody")}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-body-sm tabular-nums">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("reports.branch")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("income")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("expense")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("kpi.result")}</th>
                  <th className="py-2 pl-3 text-right font-medium">{t("kpi.cash")}</th>
                </tr>
              </thead>
              <tbody>
                {report.by_branch.map((row) => (
                  <tr key={row.name} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2 pr-3 font-medium text-neutral-900">{row.name}</td>
                    <td className="px-3 py-2 text-right">{usd(Number(row.income))}</td>
                    <td className="px-3 py-2 text-right">{usd(Number(row.expense))}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${Number(row.income) - Number(row.expense) < 0 ? "text-danger-ink" : "text-success-ink"}`}>{usd(Number(row.income) - Number(row.expense))}</td>
                    <td className="py-2 pl-3 text-right">{usd(Number(row.cash))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <Panel title={t("reports.byAccount")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-body-sm tabular-nums">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                <th className="py-2 pr-3 font-medium">{t("accounts.name")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("income")}</th>
                <th className="py-2 pl-3 text-right font-medium">{t("expense")}</th>
              </tr>
            </thead>
            <tbody>
              {report.by_account.map((row) => (
                <tr key={row.name} className="border-b border-neutral-200 last:border-0">
                  <td className="py-2 pr-3 font-medium text-neutral-900">{row.name}</td>
                  <td className="px-3 py-2 text-right">{usd(Number(row.income))}</td>
                  <td className="py-2 pl-3 text-right">{usd(Number(row.expense))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

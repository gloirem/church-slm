import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { loadActivityBudget } from "@/modules/activities/queries";
import { saveBudget } from "@/modules/finance/actions";
import { BUDGET_EXPENSE, BUDGET_INCOME, budgetRows, isRubric, occurrences, type BudgetRow } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadBudgetReport, loadRecurringItems } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { decideMinistryBudget } from "@/modules/ministries/actions";
import { loadMinistryBudgets } from "@/modules/ministries/queries";
import { Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("nav.budget") };
}

/** The year's budget against what was really received and spent, in dollars. */
export default async function FinanceBudgetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const thisYear = Number(todayIn(church.timeZone).slice(0, 4));
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : thisYear;
  const [activities, report, items, ministryBudgets, tm] = await Promise.all([loadActivityBudget(access, year), loadBudgetReport(access, year), loadRecurringItems(access), loadMinistryBudgets(access, year), getTranslations("ministries")]);
  if (!report) return <NoAccess />;
  const rate = report.rate ?? 0;
  const fixed = items
    .filter((item) => item.active && item.rubric === "fixes")
    .reduce((sum, item) => sum + occurrences(item, `${year}-01-01`, `${year}-12-31`).length * (item.currency === "USD" ? item.amount : rate > 0 ? item.amount / rate : 0), 0);
  const { income, expense } = budgetRows(report, fixed, activities);
  const sum = (rows: BudgetRow[], field: "budget" | "actual") => rows.reduce((total, row) => total + row[field], 0);
  const usd = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const line = (direction: "in" | "out", key: string) => report.lines.find((row) => row.direction === direction && row.key === key)?.amount ?? 0;
  const label = (direction: "in" | "out", key: string) => (direction === "in" ? key : key === "none" ? t("record.noRubric") : isRubric(key) ? t(`rubrics.${key}`) : key);
  const table = (direction: "in" | "out", rows: BudgetRow[]) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[460px] text-body-sm tabular-nums">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
            <th className="py-2 pr-3 font-medium">{direction === "in" ? t("record.category") : t("record.rubric")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("budgetPage.planned")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("budgetPage.actual")}</th>
            <th className="py-2 pl-3 font-medium">{t("budgetPage.share")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const share = row.budget > 0 ? Math.round((row.actual * 100) / row.budget) : null;
            const over = direction === "out" && share !== null && share > 100;
            return (
              <tr key={row.key} className="border-b border-neutral-200 last:border-0">
                <td className="py-2.5 pr-3 font-medium text-neutral-900">
                  {label(direction, row.key)}
                  {row.computed && <span className="block text-caption font-normal text-neutral-600">{t(`budgetPage.computed.${row.key === "fixes" ? "fixes" : "dimes"}`)}</span>}
                  {row.activities !== undefined && (
                    <span className="block text-caption font-normal text-neutral-600">
                      {direction === "in" ? t("budgetPage.fromActivities", { amount: usd(row.activities) }) : t("budgetPage.forActivities", { count: activities.count, amount: usd(row.activities), left: usd(row.budget - row.activities) })}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right">{formatNumber(Math.round(row.budget), locale)}</td>
                <td className="px-3 py-2.5 text-right font-semibold">{formatNumber(Math.round(row.actual), locale)}</td>
                <td className="py-2.5 pl-3">
                  {share === null ? (
                    <span className="text-neutral-600">—</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-20 overflow-hidden rounded-full bg-neutral-100">
                        <span className="block h-full rounded-full" style={{ width: `${Math.min(100, share)}%`, background: over ? "var(--color-danger, #b42318)" : "var(--chart-1)" }} />
                      </span>
                      <span className={`whitespace-nowrap ${over ? "font-semibold text-danger-ink" : ""}`}>{share}&nbsp;%</span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          <tr className="border-t-2 border-neutral-300 font-semibold">
            <td className="py-2.5 pr-3">{t("budgetPage.total")}</td>
            <td className="px-3 py-2.5 text-right">{formatNumber(Math.round(sum(rows, "budget")), locale)}</td>
            <td className="px-3 py-2.5 text-right">{formatNumber(Math.round(sum(rows, "actual")), locale)}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHeader title={t("budgetPage.title", { year })} description={t("budgetPage.body")} />
      <FinanceNav current="budget" access={access} />
      <nav aria-label={t("budgetPage.yearLabel")} className="flex flex-wrap gap-2">
        {[thisYear - 1, thisYear, thisYear + 1].map((value) => (
          <Link key={value} href={`/app/finance/budget?year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {value}
          </Link>
        ))}
      </nav>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label={t("budget.income")} value={usd(sum(income, "budget"))} />
        <Kpi label={t("budgetPage.actualIncome")} value={usd(sum(income, "actual"))} />
        <Kpi label={t("budget.expense")} value={usd(sum(expense, "budget"))} />
        <Kpi label={t("budgetPage.actualExpense")} value={usd(sum(expense, "actual"))} tone={sum(expense, "actual") > sum(expense, "budget") && sum(expense, "budget") > 0 ? "bad" : "good"} />
      </dl>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("income")}>{table("in", income)}</Panel>
        <Panel title={t("expense")}>{table("out", expense)}</Panel>
      </div>
      {access.can("finance.manage") && (
        <Panel title={t("budgetPage.edit", { year })} description={t("budgetPage.editBody")}>
          <ActionForm action={saveBudget.bind(null, year)} labels={formLabels} submitLabel={t("budgetPage.save")} connected>
            <div className="grid gap-6 xl:grid-cols-2">
              <fieldset className="flex flex-col gap-3">
                <legend className="pb-2 text-body font-semibold text-neutral-900">{t("income")}</legend>
                {BUDGET_INCOME.map((key, index) => (
                  <Input key={key} id={`in_${index}`} name={`in_${index}`} inputMode="decimal" label={key} defaultValue={String(line("in", key))} autoComplete="off" />
                ))}
              </fieldset>
              <fieldset className="flex flex-col gap-3">
                <legend className="pb-2 text-body font-semibold text-neutral-900">{t("expense")}</legend>
                {BUDGET_EXPENSE.map((key) => (
                  <Input key={key} id={`out_${key}`} name={`out_${key}`} inputMode="decimal" label={t(`rubrics.${key}`)} defaultValue={String(line("out", key))} autoComplete="off" />
                ))}
              </fieldset>
            </div>
          </ActionForm>
        </Panel>
      )}
      {access.can("finance.manage") && (
        <Panel title={tm("financePanel.title", { year })} description={tm("financePanel.body")}>
          {ministryBudgets.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{tm("financePanel.none")}</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {ministryBudgets.map((budget) => (
                <li key={budget.id} className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/app/ministries/${budget.ministry_id}?tab=budget&year=${year}`} className="font-medium text-neutral-900 underline-offset-2 hover:underline">{budget.ministry}</Link>
                    <span className="flex items-center gap-2 tabular-nums">
                      <strong>{usd(budget.total)}</strong>
                      <Badge tone={budget.status === "approved" ? "success" : budget.status === "returned" ? "danger" : "warning"}>{tm(`budgetStatus.${budget.status}`)}</Badge>
                    </span>
                  </div>
                  <ul className="grid gap-x-6 gap-y-1 text-body-sm sm:grid-cols-2">
                    {budget.lines.map((line, index) => (
                      <li key={index} className="flex justify-between gap-3 border-b border-neutral-100 py-1">
                        <span className="min-w-0 truncate text-neutral-800">{line.label} <span className="text-caption text-neutral-600">· {tm(`rubrics.${line.rubric}`)}</span></span>
                        <span className="tabular-nums">{formatNumber(Number(line.amount_usd), locale)}</span>
                      </li>
                    ))}
                  </ul>
                  {budget.decided_by_name && budget.status !== "submitted" && (
                    <p className="text-caption text-neutral-600">{tm("financePanel.decided", { status: tm(`budgetStatus.${budget.status}`), name: budget.decided_by_name })}{budget.decision_note ? ` · ${budget.decision_note}` : ""}</p>
                  )}
                  {budget.status === "submitted" && (
                    <ActionForm action={decideMinistryBudget.bind(null, budget.id)} labels={formLabels} submitLabel={tm("financePanel.decide")} variant="secondary" connected>
                      <div className="grid gap-4 md:grid-cols-3">
                        <Select id={`md_${budget.id}`} name="decision" label={tm("financePanel.decision")} defaultValue="approved">
                          <option value="approved">{tm("financePanel.approve")}</option>
                          <option value="returned">{tm("financePanel.return")}</option>
                        </Select>
                        <Textarea id={`mn_${budget.id}`} name="note" label={tm("financePanel.note")} maxLength={500} rows={1} className="md:col-span-2" />
                      </div>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </>
  );
}

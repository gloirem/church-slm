import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { BarPairs, HBars } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDateRange, formatMoney, formatMonthYear, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { stateOf } from "@/modules/activities/model";
import { loadActivities, loadActivityParts, seesCalendar } from "@/modules/activities/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { saveBudget } from "@/modules/finance/actions";
import { basisFromBooks, ENVELOPES, itemAmount, monthEnd, monthShare, planFor, plannedMonth, plannedYear, reportFor, trendYear, type Book } from "@/modules/finance/book";
import { MonthFields, PrepareFields } from "@/modules/finance/budget-fields";
import { clearBudgetMonths, prepareYear, saveBudgetMonths, saveItemChanges, type NextYearBase } from "@/modules/finance/detail-actions";
import { BUDGET_EXPENSE, BUDGET_INCOME, occurrences } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { lineName, Unexplained } from "@/modules/finance/parts";
import { loadAccounts, loadActivitySpending, loadBook, loadPlanSource } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { decideMinistryBudget } from "@/modules/ministries/actions";
import { loadMinistryBudgets } from "@/modules/ministries/queries";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("nav.budget") };
}

const PARTS = ["year", "q1", "q2", "q3", "q4", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"] as const;
type Part = (typeof PARTS)[number];
const isPart = (value: unknown): value is Part => typeof value === "string" && (PARTS as readonly string[]).includes(value);
const only = (book: Book, from: string, to: string): Pick<Book, "cells"> => ({ cells: book.cells.filter((cell) => cell.month >= from.slice(0, 7) && cell.month <= to.slice(0, 7)) });

/** The budget of a year, a quarter or a month against what was really received and spent, in dollars. */
export default async function FinanceBudgetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, tm, ta, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getTranslations("ministries"), getTranslations("activities"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const today = todayIn(church.timeZone);
  const thisYear = Number(today.slice(0, 4));
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : thisYear;
  const part: Part = isPart(query.part) ? query.part : "year";
  const canManage = access.can("finance.manage");
  const preparing = canManage && query.prepare === "1";
  const range = part === "year" ? { from: `${year}-01-01`, to: `${year}-12-31` } : part.startsWith("q") ? { from: `${year}-${String(Number(part[1]) * 3 - 2).padStart(2, "0")}-01`, to: monthEnd(`${year}-${String(Number(part[1]) * 3).padStart(2, "0")}`) } : { from: `${year}-${part}-01`, to: monthEnd(`${year}-${part}`) };

  const [{ source, span, seen }, whole, accounts, ministryBudgets, spending, calendar, before] = await Promise.all([
    loadPlanSource(access, preparing ? [year - 1, year] : [year], today),
    loadBook(access, `${year}-01-01`, `${year}-12-31`),
    loadAccounts(access),
    loadMinistryBudgets(access, year),
    loadActivitySpending(access),
    seesCalendar(access) ? loadActivities(access) : [],
    preparing ? loadBook(access, `${year - 1}-01-01`, `${year - 1}-12-31`) : null,
  ]);
  if (!whole.allowed) return <NoAccess />;
  const plan = planFor(source, range.from, range.to);
  const report = reportFor(only(whole, range.from, range.to), plan);
  const names = new Map(source.projects.map((project) => [project.id, project.name]));
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const short = (value: number) => formatNumber(Math.round(value), locale);
  const money = (value: number, currency: string) => formatMoney(value, currency === "CDF" ? "CDF" : "USD", locale);
  const share = (actual: number, planned: number) => (planned > 0 ? `${formatNumber(Math.round((actual * 100) / planned), locale)}\u00a0%` : "—");
  const monthNames = Array.from({ length: 12 }, (_, i) => formatMonthYear(`${year}-${String(i + 1).padStart(2, "0")}`, locale).split(" ")[0]);
  const partName = part === "year" ? t("detail.wholeYear") : part.startsWith("q") ? t("detail.quarter", { n: part[1] }) : monthNames[Number(part) - 1];
  const spanName = part === "year" ? t("detail.ofYear", { year }) : `${partName} ${year}`;
  const line = (group: "in" | "out", key: string) => report.lines.find((row) => row.group === group && row.key === key);
  const actual = (group: "in" | "out", key: string) => line(group, key)?.actual ?? 0;
  const envelopePlan = ENVELOPES.reduce((sum, key) => sum + plan.envelopes[key], 0);
  const envelopeActual = ENVELOPES.reduce((sum, key) => sum + actual("out", key), 0);
  const stored = (direction: "in" | "out", key: string) => source.lines.find((row) => row.year === year && row.direction === direction && row.key === key);
  const activityIncome = source.activities.filter((row) => row.starts_on.startsWith(String(year))).reduce((sum, row) => sum + row.income, 0);
  const activityExpense = source.activities.filter((row) => row.starts_on.startsWith(String(year))).reduce((sum, row) => sum + row.expense, 0);
  const actualIn = report.actualIn - report.outside;
  const trend = trendYear(year, span.first ? Number(span.first.slice(0, 4)) : null, span.last ? Number(span.last.slice(0, 4)) : null);
  const href = (change: { year?: number; part?: Part }) => `/app/finance/budget?year=${change.year ?? year}&part=${change.part ?? part}`;
  const inPeriod = calendar.filter((activity) => activity.starts_on >= range.from && activity.starts_on <= range.to);
  const parts = await loadActivityParts(access, inPeriod.map((activity) => activity.id));
  const open = whole.unexplained.filter((row) => row.entry_date >= range.from && row.entry_date <= range.to);
  const explained = whole.explained.filter((row) => row.entry_date >= range.from && row.entry_date <= range.to);
  const bar = (value: number, planned: number, over = false) => (
    <span className="flex items-center gap-2">
      <span className="h-2 w-20 overflow-hidden rounded-full bg-neutral-100">
        <span className="block h-full rounded-full" style={{ width: `${planned > 0 ? Math.min(100, (value * 100) / planned) : 0}%`, background: over && value > planned ? "var(--color-danger, #b42318)" : "var(--chart-1)" }} />
      </span>
      <span className={`whitespace-nowrap ${over && planned > 0 && value > planned ? "font-semibold text-danger-ink" : ""}`}>{share(value, planned)}</span>
    </span>
  );
  const head = "border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase";
  const months = (direction: "in" | "out", key: string, extra: number) => {
    const typed = stored(direction, key)?.months;
    return (
      <details className="mt-1">
        <summary className="cursor-pointer text-caption font-semibold text-link">{typed ? t("detail.monthsTyped") : t("detail.months")}</summary>
        <div className="mt-2 max-w-md pb-2 font-normal">
          <p className="pb-3 text-caption text-neutral-600">
            {typed ? t("detail.monthsTypedBody") : trend ? t("detail.monthsTrend", { year: trend }) : t("detail.monthsEven")} {t("detail.monthsSum")}
          </p>
          <ActionForm action={saveBudgetMonths.bind(null, year, direction, key, extra)} labels={formLabels} submitLabel={t("detail.monthsSave")} connected quiet>
            <MonthFields key={`${year}${key}${stored(direction, key)?.amount}${typed?.join()}`} names={monthNames} total={t("detail.monthsTotal")} locale={locale} values={monthNames.map((_, i) => Math.round(plannedYear(source, year, direction, key) * monthShare(source, year, direction, key, i + 1) * 100) / 100)} />
          </ActionForm>
          {typed && (
            <div className="pt-2">
              <ActionForm action={clearBudgetMonths.bind(null, year, direction, key)} labels={formLabels} submitLabel={t("detail.monthsClear")} variant="ghost" connected quiet />
            </div>
          )}
        </div>
      </details>
    );
  };

  const summary: [string, number | null, number, string?][] = [
    [t("detail.summary.income"), report.plannedIn, actualIn, "total"],
    [t("detail.summary.recurring"), plan.recurring, actual("out", "rec")],
    [t("detail.summary.activities", { count: plan.activities.length }), plan.activity, actual("out", "act")],
    [t("detail.summary.envelopes"), envelopePlan, envelopeActual],
    [t("detail.summary.projects"), plan.project, actual("out", "project")],
    ...(actual("out", "oth") > 0.5 ? [[t("detail.lines.oth"), null, actual("out", "oth")] as [string, null, number]] : []),
    [t("detail.summary.expense"), report.plannedOut, report.actualOut, "total"],
    [t("detail.summary.balance"), report.plannedIn - report.plannedOut, actualIn - report.actualOut, "result"],
  ];
  const outLines = report.lines.filter((row) => row.group === "out");

  let prepare = null;
  if (preparing && before) {
    const basis = basisFromBooks(before, year - 1, today);
    const linesOf = (direction: "in" | "out") =>
      (direction === "in" ? BUDGET_INCOME : BUDGET_EXPENSE).flatMap((key) => {
        const planned = source.lines.find((row) => row.year === year - 1 && row.direction === direction && row.key === key)?.amount ?? 0;
        const base = planned || (direction === "in" ? basis?.income[key] : basis?.envelopes[key]) || 0;
        return base > 0 ? [{ direction, key: key as string, base, real: !planned }] : [];
      });
    const lines = [...linesOf("in"), ...linesOf("out")];
    const items = source.items.filter((item) => item.active).map((item) => ({ item, dates: occurrences(item, `${year}-01-01`, `${year}-12-31`).length, base: itemAmount(item, year - 1) })).filter((row) => row.dates > 0);
    const base: NextYearBase = { lines: lines.map(({ direction, key, base: amount }) => ({ direction, key, base: amount })), items: items.map((row) => ({ id: row.item.id, base: row.base, amount: row.item.amount })) };
    const real = basis && basis.months < 12 ? t("detail.prepare.scaled") : t("detail.prepare.real");
    const rows = (direction: "in" | "out") => lines.flatMap((row, index) => (row.direction === direction ? [{ name: `l${index}`, label: direction === "in" ? row.key : lineName(row.key, t, names), note: row.real ? real : undefined, base: row.base, currency: "USD", weight: 1 }] : []));
    prepare = (
      <Panel title={t("detail.prepare.title", { year, before: year - 1 })} description={basis && basis.months < 12 ? t("detail.prepare.bodyPartial", { before: year - 1, month: monthNames[basis.months - 1] }) : t("detail.prepare.body", { before: year - 1 })}>
        {source.lines.some((row) => row.year === year && row.amount > 0) && <Notice tone="pending">{t("detail.prepare.replace", { year })}</Notice>}
        <ActionForm action={prepareYear.bind(null, year, base)} labels={formLabels} submitLabel={t("detail.prepare.submit", { year })} connected redirectTo={`/app/finance/budget?year=${year}`} confirm={t("detail.prepare.confirm", { year })}>
          <PrepareFields
            locale={locale}
            fixed={{ income: plan.project + activityIncome, expense: plan.project + activityExpense }}
            labels={{ everywhere: t("detail.prepare.everywhere"), apply: t("detail.prepare.apply"), before: String(year - 1), change: t("detail.prepare.change"), after: String(year), income: t("detail.summary.income"), expense: t("detail.summary.expense"), balance: t("detail.summary.balance"), percentOf: t("detail.changeFor") }}
            groups={[
              { title: t("detail.incomeTitle"), none: t("detail.prepare.none", { year: year - 1 }), side: "in", rows: rows("in") },
              { title: t("detail.envelopesTitle"), none: t("detail.prepare.none", { year: year - 1 }), side: "out", rows: rows("out") },
              {
                title: t("detail.prepare.items"),
                none: t("detail.noItems"),
                side: "out",
                rows: items.map((row, index) => ({ name: `i${index}`, label: row.item.label, note: t("detail.dates", { count: row.dates }), base: row.base, currency: row.item.currency, weight: row.dates * (row.item.currency === "USD" ? 1 : source.rate > 0 ? 1 / source.rate : 0) })),
              },
            ]}
          />
          <p className="text-body-sm text-neutral-700">
            {t("detail.prepare.activities", { count: plan.activities.length, amount: usd(activityExpense) })}{" "}
            <Link href="/app/activities" className="font-semibold text-link underline underline-offset-4">
              {t("detail.openCalendar")}
            </Link>
          </p>
        </ActionForm>
      </Panel>
    );
  }

  return (
    <>
      <PageHeader title={t("budgetPage.title", { year })} description={t("budgetPage.body")} />
      <FinanceNav current="budget" access={access} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("budgetPage.yearLabel")} className="flex flex-wrap gap-2">
          {[...new Set([thisYear - 1, thisYear, thisYear + 1, thisYear + 2, year])].sort().map((value) => (
            <Link key={value} href={href({ year: value })} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
              {value}
            </Link>
          ))}
        </nav>
        {canManage && (
          <Link href={preparing ? href({}) : `/app/finance/budget?year=${year}&prepare=1`} className={buttonClasses("secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {preparing ? t("detail.prepare.back") : t("detail.prepare.open", { year, before: year - 1 })}
          </Link>
        )}
      </div>
      {prepare ?? (
        <>
          <nav aria-label={t("detail.partLabel")} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {PARTS.map((key) => (
              <Link key={key} href={href({ part: key })} aria-current={key === part ? "page" : undefined} className={`shrink-0 rounded-full border px-3 py-1.5 text-body-sm font-medium first-letter:uppercase ${key === part ? "border-brand bg-brand text-on-brand" : "border-neutral-300 text-neutral-800"}`}>
                {key === "year" ? t("detail.wholeYear") : key.startsWith("q") ? t("detail.quarter", { n: key[1] }) : monthNames[Number(key) - 1]}
              </Link>
            ))}
          </nav>

          {(open.length > 0 || explained.length > 0) && (
            <Panel title={t("explain.title")} description={access.can("finance.validate") || canManage ? t("explain.body") : t("explain.bodyRead")}>
              <Unexplained open={open} explained={explained} locale={locale} canExplain={access.can("finance.validate") || canManage} labels={formLabels} />
            </Panel>
          )}

          <Panel title={t("detail.summary.title", { period: spanName })} description={t("detail.summary.body", { rate: formatNumber(source.rate, locale) })}>
            <div className="overflow-x-auto">
              <table className="w-full text-body tabular-nums">
                <thead>
                  <tr className={head}>
                    <th className="py-2" />
                    <th className="px-3 py-2 text-right font-medium">{t("budgetPage.planned")}</th>
                    <th className="py-2 pl-3 text-right font-medium">{t("budgetPage.actual")}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map(([label, planned, value, kind]) => (
                    <tr key={label} className={`border-b border-neutral-200 last:border-0 ${kind ? "font-semibold" : ""} ${kind === "result" ? "text-h3" : ""}`}>
                      <td className="py-2.5 pr-3 text-neutral-900">{label}</td>
                      <td className={`px-3 py-2.5 text-right whitespace-nowrap ${kind === "result" && (planned ?? 0) < 0 ? "text-danger-ink" : ""}`}>{planned === null ? "—" : usd(planned)}</td>
                      <td className={`py-2.5 pl-3 text-right whitespace-nowrap ${kind === "result" && value < 0 ? "text-danger-ink" : ""}`}>{usd(value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-body-sm text-neutral-600">
              {t("detail.summary.note")} {report.outside > 0.5 && t("detail.summary.outside", { amount: usd(report.outside) })} {part !== "year" && trend && t("detail.summary.trend", { year: trend })}
            </p>
          </Panel>

          {part === "year" && (
            <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
              {(["out", "in"] as const).map((group) => (
                <Panel key={group} title={t(group === "out" ? "detail.monthlyExpense" : "detail.monthlyIncome")}>
                  <BarPairs
                    label={t(group === "out" ? "detail.monthlyExpense" : "detail.monthlyIncome")}
                    names={[t("budgetPage.planned"), t("budgetPage.actual")]}
                    format={short}
                    data={monthNames.map((name, i) => {
                      const month = `${year}-${String(i + 1).padStart(2, "0")}`;
                      const monthly = reportFor(only(whole, month, month), planFor(source, `${month}-01`, monthEnd(month)));
                      return { label: name.slice(0, 3), a: group === "out" ? monthly.plannedOut : monthly.plannedIn, b: group === "out" ? monthly.actualOut : monthly.actualIn - monthly.outside };
                    })}
                  />
                </Panel>
              ))}
            </div>
          )}

          <Panel title={t("detail.gapsTitle")} description={t("detail.gapsBody")}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-body-sm tabular-nums">
                <thead>
                  <tr className={head}>
                    <th className="py-2 pr-3 font-medium">{t("detail.line")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("budgetPage.planned")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("budgetPage.actual")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("detail.gap")}</th>
                    <th className="py-2 pl-3 text-right font-medium">{t("budgetPage.share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...outLines.map((row) => ({ label: lineName(row.key, t, names), planned: row.planned, actual: row.actual, gap: row.gap, strong: false })), { label: t("detail.summary.expense"), planned: report.plannedOut, actual: report.actualOut, gap: report.plannedOut - report.actualOut, strong: true }, { label: t("detail.summary.income"), planned: report.plannedIn, actual: actualIn, gap: actualIn - report.plannedIn, strong: true }].map((row) => (
                    <tr key={row.label} className={`border-b border-neutral-200 last:border-0 ${row.strong ? "font-semibold" : ""}`}>
                      <td className="py-2 pr-3 text-neutral-900">{row.label}</td>
                      <td className="px-3 py-2 text-right">{short(row.planned)}</td>
                      <td className="px-3 py-2 text-right">{short(row.actual)}</td>
                      <td className={`px-3 py-2 text-right ${row.gap < -0.5 ? "text-danger-ink" : ""}`}>
                        {row.gap > 0.5 ? "+" : ""}
                        {short(row.gap)}
                      </td>
                      <td className="py-2 pl-3 text-right">{share(row.actual, row.planned)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <Panel title={t("detail.splitTitle")} description={t("detail.splitBody", { amount: usd(report.plannedOut) })}>
              {report.plannedOut > 0 ? <HBars format={usd} rows={outLines.filter((row) => row.planned > 0).sort((a, b) => b.planned - a.planned).map((row) => ({ label: lineName(row.key, t, names), value: row.planned, hint: share(row.planned, report.plannedOut) }))} /> : <p className="text-body-sm text-neutral-600">{t("detail.nothingPlanned")}</p>}
            </Panel>
            <Panel title={t("detail.boxesTitle")}>
              <HBars format={usd} rows={accounts.map((account) => ({ label: account.name, value: whole.cells.filter((cell) => cell.direction === "out" && cell.account === account.id && cell.month >= range.from.slice(0, 7) && cell.month <= range.to.slice(0, 7)).reduce((sum, cell) => sum + Number(cell.usd), 0) }))} />
            </Panel>
          </div>

          <Panel title={t("detail.activitiesTitle", { count: plan.activities.length })} description={t("detail.activitiesBody")}>
            {seen.proposed > 0 && part === "year" && <Notice tone="info">{t("detail.proposed", { count: seen.proposed })}</Notice>}
            {inPeriod.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{plan.activities.length > 0 ? plan.activities.map((activity) => `${activity.title} (${usd(activity.expense)})`).join(" · ") : t("detail.noActivities")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {inPeriod.map((activity) => {
                  const lines = parts.lines.filter((row) => row.activity_id === activity.id && row.direction === "out");
                  const planned = lines.reduce((sum, row) => sum + row.amount, 0);
                  const spent = spending.get(activity.id) ?? 0;
                  return (
                    <li key={activity.id} className={`flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 ${activity.status === "cancelled" ? "opacity-60" : ""}`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <Link href={`/app/activities/${activity.id}`} className="text-body font-semibold text-link underline underline-offset-4">
                          {activity.title}
                        </Link>
                        <strong className={`tabular-nums ${activity.status === "cancelled" ? "line-through" : ""}`}>{usd(planned)}</strong>
                      </div>
                      <p className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-600">
                        <span>{formatDateRange(activity.starts_on, activity.ends_on ?? activity.starts_on, locale, "UTC")}</span>
                        {activity.lead && <span>· {activity.lead}</span>}
                        <Badge tone={activity.status === "done" ? "success" : activity.status === "cancelled" ? "danger" : "neutral"}>{ta(`states.${stateOf(activity, today)}`)}</Badge>
                      </p>
                      {spent > 0 && <div className="flex flex-wrap items-center gap-3 text-body-sm">{t("detail.spentSoFar", { amount: usd(spent) })} {bar(spent, planned, true)}</div>}
                      {lines.length > 0 && (
                        <details>
                          <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("detail.items", { count: lines.length })}</summary>
                          <ul className="mt-1 flex flex-col gap-1 pl-3 text-body-sm">
                            {lines.map((row) => (
                              <li key={row.id} className="flex justify-between gap-3">
                                <span>{row.label}</span>
                                <span className="tabular-nums">{usd(row.amount)}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title={t("detail.recurringTitle")} description={canManage && part === "year" ? t("detail.recurringEdit") : t("detail.recurringBody")}>
            {plan.items.filter((row) => row.count > 0).length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("detail.noItems")}</p>
            ) : (
              (() => {
                const rows = plan.items.filter((row) => row.count > 0);
                const editable = canManage && part === "year";
                const table = (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-body-sm tabular-nums">
                      <thead>
                        <tr className={head}>
                          <th className="py-2 pr-3 font-medium">{t("recurring.label")}</th>
                          <th className="px-3 py-2 text-right font-medium">{t("detail.occurrences")}</th>
                          <th className="px-3 py-2 text-right font-medium">{t("detail.change", { year })}</th>
                          <th className="px-3 py-2 text-right font-medium">{t("budgetPage.planned")}</th>
                          <th className="py-2 pl-3 text-right font-medium">{t("budgetPage.actual")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(({ item, count, planned }) => {
                          const change = Number(item.yearly_change[String(year)] ?? 0);
                          return (
                            <tr key={item.id} className="border-b border-neutral-200 last:border-0">
                              <td className="py-2 pr-3 font-medium text-neutral-900">
                                {item.label}
                                <span className="block text-caption font-normal text-neutral-600">{t(`detail.kinds.${item.expense_kind === "courante" ? "courante" : "fixe"}`)}</span>
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                {count} × {money(itemAmount(item, year), item.currency)}
                                {change !== 0 && <span className="block text-caption text-neutral-600">{t("detail.baseAmount", { amount: money(item.amount, item.currency) })}</span>}
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                {editable ? (
                                  <>
                                    <input name={`p_${item.id}`} defaultValue={change === 0 ? "" : String(change)} placeholder="0" autoComplete="off" aria-label={`${t("detail.changeFor")} ${item.label}`} className="min-h-11 w-16 rounded-md border border-neutral-500 bg-neutral-0 px-2 text-right text-body" /> %
                                  </>
                                ) : change === 0 ? (
                                  "—"
                                ) : (
                                  `${change > 0 ? "+" : ""}${formatNumber(change, locale)} %`
                                )}
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">{money(planned, item.currency)}</td>
                              <td className="py-2 pl-3 text-right whitespace-nowrap">{part === "year" ? money(Number(whole.items[item.id] ?? 0), item.currency) : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
                return editable ? (
                  <ActionForm action={saveItemChanges.bind(null, year, rows.map((row) => row.item.id))} labels={formLabels} submitLabel={t("detail.changesSave")} connected>
                    {table}
                  </ActionForm>
                ) : (
                  table
                );
              })()
            )}
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <Panel title={t("detail.envelopesTitle")} description={t("detail.envelopesBody")}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {ENVELOPES.map((key) => (
                  <li key={key} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-body-sm tabular-nums">
                      <span className="font-medium text-neutral-900">{t(`rubrics.${key}`)}</span>
                      <span className="whitespace-nowrap">
                        {short(actual("out", key))} / <strong>{usd(plan.envelopes[key])}</strong>
                      </span>
                    </div>
                    <div className="text-body-sm">{bar(actual("out", key), plan.envelopes[key], true)}</div>
                    {key === "dimes" && (
                      <>
                        <p className="text-caption text-neutral-600">{t("budgetPage.computed.dimes")}</p>
                        {part === "year" && (
                          <details>
                            <summary className="cursor-pointer text-caption font-semibold text-link">{t("detail.months")}</summary>
                            <div className="overflow-x-auto pt-2">
                              <table className="w-full text-body-sm tabular-nums">
                                <thead>
                                  <tr className={head}>
                                    <th className="py-1.5 pr-2 font-medium">{t("entries.month")}</th>
                                    <th className="px-2 py-1.5 text-right font-medium">{t("detail.tithes")}</th>
                                    <th className="px-2 py-1.5 text-right font-medium">{t("detail.offerings")}</th>
                                    <th className="py-1.5 pl-2 text-right font-medium">{t("rubrics.dimes")}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {monthNames.map((name, i) => (
                                    <tr key={name} className="border-b border-neutral-200 last:border-0">
                                      <td className="py-1.5 pr-2 capitalize">{name}</td>
                                      <td className="px-2 py-1.5 text-right">{short(plannedMonth(source, year, "in", "Dîme", i + 1))}</td>
                                      <td className="px-2 py-1.5 text-right">{short(plannedMonth(source, year, "in", "Offrande", i + 1))}</td>
                                      <td className="py-1.5 pl-2 text-right font-semibold">{short(plannedMonth(source, year, "out", "dimes", i + 1))}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </details>
                        )}
                      </>
                    )}
                    {key === "prog" && activityExpense > 0 && <p className="text-caption text-neutral-600">{t("detail.progNote", { amount: usd(activityExpense) })}</p>}
                    {key !== "dimes" && canManage && part === "year" && months("out", key, key === "prog" ? activityExpense : 0)}
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title={t("detail.incomeTitle")} description={t("detail.incomeBody")}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {report.lines
                  .filter((row) => row.group === "in" && row.key.startsWith("cat:") && !(BUDGET_INCOME as readonly string[]).includes(row.key.slice(4)))
                  .map((row) => ({ key: row.key.slice(4), planned: 0 }))
                  .reduce((rows, row) => [...rows, row], BUDGET_INCOME.map((key) => ({ key: key as string, planned: plan.income[key] })))
                  .map(({ key, planned }) => (
                    <li key={key} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-body-sm tabular-nums">
                        <span className="font-medium text-neutral-900">{key}</span>
                        <span className="whitespace-nowrap">
                          {short(actual("in", `cat:${key}`))} / <strong>{usd(planned)}</strong>
                        </span>
                      </div>
                      <div className="text-body-sm">{bar(actual("in", `cat:${key}`), planned)}</div>
                      {key === "Autre contribution" && activityIncome > 0 && <p className="text-caption text-neutral-600">{t("detail.otherNote", { amount: usd(activityIncome) })}</p>}
                      {canManage && part === "year" && (BUDGET_INCOME as readonly string[]).includes(key) && months("in", key, key === "Autre contribution" ? -activityIncome : 0)}
                    </li>
                  ))}
                {source.projects
                  .filter((project) => plan.projects[project.id] > 0.005)
                  .map((project) => (
                    <li key={project.id} className="py-2.5 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-body-sm tabular-nums">
                        <span className="min-w-0 font-medium text-neutral-900">{lineName(`pj:${project.id}`, t, names)}</span>
                        <span className="whitespace-nowrap">
                          {short(actual("in", `pj:${project.id}`))} / <strong>{usd(plan.projects[project.id])}</strong>
                        </span>
                      </div>
                      <div className="text-body-sm">{bar(actual("in", `pj:${project.id}`), plan.projects[project.id])}</div>
                      <p className="text-caption text-neutral-600">{t("detail.projectNote", { target: money(project.target, project.currency) })}</p>
                    </li>
                  ))}
              </ul>
            </Panel>
          </div>

          {canManage && part === "year" && (
            <Panel title={t("budgetPage.edit", { year })} description={t("detail.editBody")}>
              <ActionForm action={saveBudget.bind(null, year)} labels={formLabels} submitLabel={t("budgetPage.save")} connected>
                <div className="grid gap-6 xl:grid-cols-2">
                  <fieldset className="flex flex-col gap-3">
                    <legend className="pb-2 text-body font-semibold text-neutral-900">{t("income")}</legend>
                    {BUDGET_INCOME.map((key, index) => (
                      <Input key={`${year}${key}`} id={`in_${index}`} name={`in_${index}`} inputMode="decimal" label={key} helper={key === "Autre contribution" && activityIncome > 0 ? t("detail.withoutActivities") : undefined} defaultValue={String(stored("in", key)?.amount ?? 0)} autoComplete="off" />
                    ))}
                  </fieldset>
                  <fieldset className="flex flex-col gap-3">
                    <legend className="pb-2 text-body font-semibold text-neutral-900">{t("expense")}</legend>
                    {BUDGET_EXPENSE.map((key) => (
                      <Input key={`${year}${key}`} id={`out_${key}`} name={`out_${key}`} inputMode="decimal" label={t(`rubrics.${key}`)} helper={key === "prog" && activityExpense > 0 ? t("detail.withActivities") : undefined} defaultValue={String(stored("out", key)?.amount ?? 0)} autoComplete="off" />
                    ))}
                  </fieldset>
                </div>
              </ActionForm>
            </Panel>
          )}
          {canManage && (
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
      )}
    </>
  );
}

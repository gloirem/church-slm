import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { BarPairs, HBars, Kpi } from "@/components/ui/charts";
import { Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatMoney, formatMonthYear, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { cashSteps, forecastFor, gapSteps, isReportPeriod, monthsBetween, planFor, reportFor, seriesFor, treasury, whyLine, wholePeriod, type ReportLine } from "@/modules/finance/book";
import { commentReport } from "@/modules/finance/detail-actions";
import { isRubric } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { lineName, PeriodPicker, Unexplained, Waterfall, WaterfallKey, whyText } from "@/modules/finance/parts";
import { PrintButton } from "@/modules/finance/print-button";
import { loadAccounts, loadActivitySpending, loadBook, loadFinanceReport, loadJournalSpan, loadPlanSource, loadReportComments } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("reports.title") };
}

const DATE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The report of any period: a summary in words, two waterfalls, the budget line by line with what explains it, and where the year is heading. */
export default async function FinanceReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const today = todayIn(church.timeZone);
  const typed = typeof query.from === "string" && DATE.test(query.from) && typeof query.to === "string" && DATE.test(query.to) ? { from: query.from, to: query.to } : null;
  const period = isReportPeriod(query.p) ? query.p : typed ? "custom" : "year";
  const range = period === "custom" ? (typed ? (typed.from <= typed.to ? typed : { from: typed.to, to: typed.from }) : wholePeriod("month", today, null)) : wholePeriod(period, today, period === "all" ? (await loadJournalSpan(access)).first : null);
  const end = range.to < today ? range.to : today;
  const header = (
    <>
      <PageHeader title={t("reports.title")} description={t("reports.period", { from: formatLongDate(range.from, locale, "UTC"), to: formatLongDate(range.to, locale, "UTC") })} actions={<PrintButton label={t("reports.print")} />} />
      <div className="print:hidden">
        <FinanceNav current="reports" access={access} />
      </div>
      <PeriodPicker path="/app/finance/reports" period={period} from={range.from} to={range.to} today={today} />
    </>
  );
  if (range.from > today) {
    return (
      <>
        {header}
        <Notice tone="info">{t("report.future")}</Notice>
      </>
    );
  }
  const years = [...new Set(monthsBetween(range.from, end).map((month) => Number(month.slice(0, 4))))];
  const yearStart = `${end.slice(0, 4)}-01-01`;
  const [{ source }, book, sinceJanuary, accounts, comments, byChurch, spending] = await Promise.all([
    loadPlanSource(access, years, today),
    loadBook(access, range.from, end),
    range.from === yearStart ? null : loadBook(access, yearStart, end),
    loadAccounts(access),
    loadReportComments(access, range.from, range.to),
    loadFinanceReport(access, range.from, end),
    loadActivitySpending(access),
  ]);
  if (!book.allowed) return <NoAccess />;
  const canComment = access.can("finance.manage");
  const names = new Map(source.projects.map((project) => [project.id, project.name]));
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const short = (value: number) => formatNumber(Math.round(value), locale);
  const compact = (value: number) => `${short(value)}\u00a0USD`;
  const money = (value: number, currency: string) => formatMoney(Number(value), currency === "CDF" ? "CDF" : "USD", locale);
  const plan = planFor(source, range.from, end);
  const report = reportFor(book, plan);
  const forecast = forecastFor(source, sinceJanuary ?? book, end);
  const held = treasury(book, source.rate);
  const result = report.actualIn - report.actualOut;
  const plannedResult = report.plannedIn - report.plannedOut;
  const share = (actual: number, planned: number) => (planned > 0 && actual / planned < 20 ? `${formatNumber(Math.round((actual * 100) / planned), locale)}\u00a0%` : "—");
  const signed = (value: number, format = usd) => `${value >= 0 ? "+" : "−"}${format(Math.abs(value))}`;
  const name = (key: string) => lineName(key, t, names);
  const unexplained = book.unexplained.reduce((sum, row) => sum + Number(row.usd), 0);
  const widest = report.lines.filter((line) => line.planned > 0 && Math.abs(line.gap) > 0.5).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 3);
  const summary = [
    t(result >= 0 ? "report.sum.surplus" : "report.sum.deficit", { income: usd(report.actualIn), expense: usd(report.actualOut), result: usd(Math.abs(result)) }),
    report.hasBudget ? t("report.sum.budget", { income: usd(report.plannedIn), incomeShare: share(report.actualIn, report.plannedIn), expense: usd(report.plannedOut), expenseShare: share(report.actualOut, report.plannedOut), result: usd(plannedResult) }) : t("report.sum.noBudget"),
    report.hasBudget && widest.length > 0 ? t("report.sum.gaps", { list: widest.map((line) => `${name(line.key)} (${signed(line.gap)}, ${t(line.gap >= 0 ? "report.good" : "report.bad")})`).join(", ") }) : null,
    t("report.sum.cash", { before: usd(held.before), after: usd(held.after) }),
    book.unexplained.length > 0 ? t("report.sum.unexplained", { count: book.unexplained.length, amount: usd(unexplained) }) : null,
  ].filter((text): text is string => text !== null);
  const series = seriesFor(book, range.from, end);
  const byMonth = monthsBetween(range.from, end).length >= 2;
  const actuals = (group: "in" | "out") => report.lines.filter((line) => line.group === group && line.actual > 0).sort((a, b) => b.actual - a.actual).map((line) => ({ label: name(line.key), value: line.actual, of: line.planned > 0 ? line.planned : undefined, hint: line.planned > 0 ? t("report.plannedHint", { amount: compact(line.planned) }) : undefined }));
  const head = "border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase";
  const row = (line: ReportLine) => {
    const comment = comments.get(line.key);
    return (
      <tr key={`${line.group}${line.key}`} className="border-b border-neutral-200 align-top">
        <td className="py-2.5 pr-3 font-medium text-neutral-900">{name(line.key)}</td>
        <td className="px-3 py-2.5 text-right whitespace-nowrap">{report.hasBudget || line.planned > 0 ? short(line.planned) : "—"}</td>
        <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">{short(line.actual)}</td>
        <td className={`px-3 py-2.5 text-right whitespace-nowrap ${line.planned && line.gap < -0.5 ? "text-danger-ink" : ""}`}>{line.planned ? signed(line.gap, short) : "—"}</td>
        <td className="px-3 py-2.5 text-right whitespace-nowrap">{share(line.actual, line.planned)}</td>
        <td className="py-2.5 pl-3 text-neutral-700">
          {whyText(whyLine(line, book, range.from, end), t, locale)}
          {comment && (
            <p className="mt-1 text-neutral-900">
              <strong>{t("report.comment")}</strong> {comment.body} {comment.by && <span className="text-caption text-neutral-600">({comment.by})</span>}
            </p>
          )}
          {canComment && (
            <details className="mt-1 print:hidden">
              <summary className="cursor-pointer text-caption font-semibold text-link">{comment ? t("report.commentEdit") : t("report.commentAdd")}</summary>
              <div className="mt-2 max-w-md">
                <ActionForm action={commentReport.bind(null, range.from, range.to, line.key)} labels={formLabels} submitLabel={t("report.commentSave")} variant="secondary" connected quiet>
                  <Textarea id={`c_${line.key}`} name="comment" rows={2} label={t("report.commentLabel")} helper={t("report.commentHelper")} maxLength={500} defaultValue={comment?.body ?? ""} />
                </ActionForm>
              </div>
            </details>
          )}
        </td>
      </tr>
    );
  };
  const totalRow = (label: string, planned: number, actual: number, gap: number) => (
    <tr key={label} className="border-b-2 border-neutral-300 bg-neutral-50 font-semibold">
      <td className="py-2.5 pr-3 pl-1">{label}</td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">{report.hasBudget ? short(planned) : "—"}</td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">{short(actual)}</td>
      <td className={`px-3 py-2.5 text-right whitespace-nowrap ${report.hasBudget && gap < -0.5 ? "text-danger-ink" : ""}`}>{report.hasBudget ? signed(gap, short) : "—"}</td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">{share(actual, planned)}</td>
      <td />
    </tr>
  );

  return (
    <>
      {header}
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label={t("report.received")} value={compact(report.actualIn)} note={report.hasBudget ? t("report.ofPlanned", { share: share(report.actualIn, report.plannedIn), amount: compact(report.plannedIn) }) : t("report.noBudget")} />
        <Kpi label={t("report.spent")} value={compact(report.actualOut)} note={report.hasBudget ? t("report.ofPlanned", { share: share(report.actualOut, report.plannedOut), amount: compact(report.plannedOut) }) : t("report.noBudget")} />
        <Kpi label={t("kpi.result")} value={compact(result)} note={report.hasBudget ? t("report.plannedHint", { amount: compact(plannedResult) }) : result >= 0 ? t("kpi.surplus") : t("kpi.deficit")} tone={result >= 0 ? "good" : "bad"} />
        <Kpi label={t("report.cashEnd")} value={compact(held.after)} note={t("report.overPeriod", { amount: signed(held.after - held.before, compact) })} />
      </dl>

      <Panel title={t("report.summary")}>
        {summary.map((text) => (
          <p key={text} className="text-body text-neutral-900">
            {text}
          </p>
        ))}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("report.cashFlow")}>
          <Waterfall steps={cashSteps(report, held.before, held.after)} name={name} format={short} label={t("report.cashFlow")} />
          <WaterfallKey names={[t("report.key.balance"), t("report.key.in"), t("report.key.out")]} />
        </Panel>
        <Panel title={t("report.gapFlow")}>
          {report.hasBudget ? (
            <>
              <Waterfall steps={gapSteps(report)} name={name} format={short} label={t("report.gapFlow")} />
              <WaterfallKey names={[t("kpi.result"), t("report.key.good"), t("report.key.bad")]} />
            </>
          ) : (
            <p className="text-body-sm text-neutral-600">
              {t("report.gapNone")}{" "}
              <Link href="/app/finance/budget" className="font-semibold text-link underline underline-offset-4">
                {t("nav.budget")}
              </Link>
            </p>
          )}
        </Panel>
      </div>

      <Panel title={t("report.table")} description={`${t("report.tableBody")}${end < range.to ? ` ${t("report.until", { date: formatShortDate(end, locale, "UTC") })}` : ""}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-body-sm tabular-nums">
            <thead>
              <tr className={head}>
                <th className="w-[19%] py-2 pr-3 font-medium">{t("detail.line")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("budgetPage.planned")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("budgetPage.actual")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("detail.gap")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("budgetPage.share")}</th>
                <th className="w-[38%] py-2 pl-3 font-medium">{t("report.explanation")}</th>
              </tr>
            </thead>
            <tbody>
              {report.lines.filter((line) => line.group === "in").map(row)}
              {totalRow(t("detail.summary.income"), report.plannedIn, report.actualIn, report.actualIn - report.plannedIn)}
              {report.lines.filter((line) => line.group === "out").map(row)}
              {totalRow(t("detail.summary.expense"), report.plannedOut, report.actualOut, report.plannedOut - report.actualOut)}
              <tr className="font-semibold">
                <td className="py-2.5 pr-3 pl-1">{t("kpi.result")}</td>
                <td className="px-3 py-2.5 text-right">{report.hasBudget ? short(plannedResult) : "—"}</td>
                <td className="px-3 py-2.5 text-right">{short(result)}</td>
                <td className="px-3 py-2.5 text-right">{report.hasBudget ? signed(result - plannedResult, short) : "—"}</td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title={t(byMonth ? "report.byMonth" : "report.byWeek")}>
        <BarPairs label={t(byMonth ? "report.byMonth" : "report.byWeek")} names={[t("income"), t("expense")]} format={short} data={series.map((slot) => ({ label: byMonth ? formatMonthYear(slot.from.slice(0, 7), locale).slice(0, 3) : formatShortDate(slot.from, locale, "UTC").slice(0, 5), a: slot.income, b: slot.expense }))} />
        <details>
          <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("report.figures")}</summary>
          <div className="overflow-x-auto pt-2">
            <table className="w-full min-w-[420px] text-body-sm tabular-nums">
              <tbody>
                {series.map((slot) => (
                  <tr key={slot.from} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2 pr-3 font-medium capitalize">{byMonth ? formatMonthYear(slot.from.slice(0, 7), locale) : `${formatShortDate(slot.from, locale, "UTC")} – ${formatShortDate(slot.to, locale, "UTC")}`}</td>
                    <td className="px-3 py-2 text-right text-success-ink">+{short(slot.income)}</td>
                    <td className="px-3 py-2 text-right text-danger-ink">−{short(slot.expense)}</td>
                    <td className="py-2 pl-3 text-right font-semibold">{short(slot.income - slot.expense)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("report.byExpense")}>{report.actualOut > 0 ? <HBars format={compact} rows={actuals("out")} /> : <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>}</Panel>
        <Panel title={t("report.byIncome")}>{report.actualIn > 0 ? <HBars format={compact} rows={actuals("in")} /> : <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>}</Panel>
      </div>

      <Panel title={t("report.forecast", { year: forecast.year })} description={forecast.hasBudget ? t("report.forecastBudget") : t("report.forecastPace", { year: forecast.year })}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-body-sm tabular-nums">
            <thead>
              <tr className={head}>
                <th className="py-2" />
                <th className="px-3 py-2 text-right font-medium">{t("report.doneBy", { date: formatShortDate(end, locale, "UTC") })}</th>
                <th className="px-3 py-2 text-right font-medium">{t("report.rest")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("report.expected")}</th>
                <th className="py-2 pl-3 text-right font-medium">{t("report.yearBudget")}</th>
              </tr>
            </thead>
            <tbody>
              {[
                [t("income"), forecast.realIn, forecast.restIn, forecast.budgetIn],
                [t("expense"), forecast.realOut, forecast.restOut, forecast.budgetOut],
                [t("kpi.result"), forecast.realIn - forecast.realOut, forecast.restIn - forecast.restOut, forecast.budgetIn - forecast.budgetOut],
              ].map(([label, real, rest, budget], index) => (
                <tr key={String(label)} className={`border-b border-neutral-200 last:border-0 ${index === 2 ? "font-semibold" : ""}`}>
                  <td className="py-2.5 pr-3 text-neutral-900">{label}</td>
                  <td className="px-3 py-2.5 text-right">{compact(Number(real))}</td>
                  <td className="px-3 py-2.5 text-right">{compact(Number(rest))}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{compact(Number(real) + Number(rest))}</td>
                  <td className="py-2.5 pl-3 text-right">{forecast.hasBudget ? compact(Number(budget)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("report.boxes", { date: formatShortDate(end, locale, "UTC") })}>
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm tabular-nums">
              <thead>
                <tr className={head}>
                  <th className="py-2 pr-3 font-medium">{t("accounts.name")}</th>
                  <th className="px-3 py-2 text-right font-medium">USD</th>
                  <th className="px-3 py-2 text-right font-medium">CDF</th>
                  <th className="py-2 pl-3 text-right font-medium">{t("report.inDollars")}</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => {
                  const balance = (currency: string) => Number(book.balances.find((line) => line.account === account.id && line.currency === currency)?.after ?? 0);
                  return (
                    <tr key={account.id} className="border-b border-neutral-200">
                      <td className="py-2 pr-3 font-medium text-neutral-900">{account.name}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(balance("USD"), locale, 2)}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(balance("CDF"), locale, 0)}</td>
                      <td className="py-2 pl-3 text-right">{short(treasury(book, source.rate, account.id).after)}</td>
                    </tr>
                  );
                })}
                <tr className="font-semibold">
                  <td className="py-2 pr-3">{t("budgetPage.total")}</td>
                  <td colSpan={2} />
                  <td className="py-2 pl-3 text-right">{short(held.after)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title={t("report.activities")}>
          {plan.activities.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("detail.noActivities")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {plan.activities.map((activity) => (
                <li key={activity.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-body-sm">
                  <span className="font-medium text-neutral-900">{activity.title}</span>
                  <span className="tabular-nums">
                    {usd(spending.get(activity.id) ?? 0)} / {usd(activity.expense)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={t("reports.top")}>
        {book.largest.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {book.largest.map((expense, index) => (
              <li key={index} className="flex justify-between gap-3 py-2 text-body-sm">
                <span className="min-w-0">
                  <span className="font-medium text-neutral-900">{expense.rubric && isRubric(expense.rubric) ? t(`rubrics.${expense.rubric}`) : expense.category}</span>
                  <span className="block text-caption break-words text-neutral-600">{[formatShortDate(expense.entry_date, locale, "UTC"), expense.note].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {money(expense.amount, expense.currency)}
                  {expense.currency === "CDF" && <span className="block text-caption font-normal text-neutral-600">≈ {compact(Number(expense.usd))}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {(book.unexplained.length > 0 || book.explained.length > 0) && (
        <Panel title={t("reports.unjustified")} description={report.actualOut > 0 && book.unexplained.length > 0 ? t("report.unexplainedShare", { share: share(unexplained, report.actualOut) }) : undefined}>
          <Unexplained open={book.unexplained} explained={book.explained} locale={locale} canExplain={access.can("finance.validate") || canComment} labels={formLabels} />
        </Panel>
      )}
      {byChurch && byChurch.by_branch.length > 1 && (
        <Panel title={t("reports.byBranch")} description={t("reports.byBranchBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {byChurch.by_branch.map((branch) => (
              <li key={branch.name} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-body-sm tabular-nums">
                <span className="font-medium text-neutral-900">{branch.name}</span>
                <span>
                  {t("income")} {compact(Number(branch.income))} · {t("expense")} {compact(Number(branch.expense))} · {t("kpi.cash")} <strong>{compact(Number(branch.cash))}</strong> <Badge tone={Number(branch.income) >= Number(branch.expense) ? "success" : "warning"}>{compact(Number(branch.income) - Number(branch.expense))}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

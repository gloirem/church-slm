import "server-only";
import type { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatNumber } from "@/lib/format";
import type { MembersAccess } from "@/modules/members/access";
import { forecastFor, isReportPeriod, monthsBetween, planFor, reportFor, treasury, wholePeriod, type ReportPeriod } from "./book";
import { lineName } from "./parts";
import { loadAccounts, loadActivitySpending, loadBook, loadFinanceReport, loadJournalSpan, loadPlanSource, loadReportComments } from "./queries";

export type FinanceWords = Awaited<ReturnType<typeof getTranslations<"finance">>>;
const DATE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The period asked for in the address: a usual one, or two dates. */
export async function readPeriod(access: MembersAccess, query: Record<string, string | string[] | undefined>, today: string): Promise<{ period: ReportPeriod; range: { from: string; to: string }; end: string }> {
  const typed = typeof query.from === "string" && DATE.test(query.from) && typeof query.to === "string" && DATE.test(query.to) ? { from: query.from, to: query.to } : null;
  const period = isReportPeriod(query.p) ? query.p : typed ? "custom" : "year";
  const range = period === "custom" ? (typed ? (typed.from <= typed.to ? typed : { from: typed.to, to: typed.from }) : wholePeriod("month", today, null)) : wholePeriod(period, today, period === "all" ? (await loadJournalSpan(access)).first : null);
  return { period, range, end: range.to < today ? range.to : today };
}

/** All the figures of the report, the same for the page, the PDF and the PowerPoint file. */
export async function loadReport(access: MembersAccess, range: { from: string; to: string }, end: string, today: string) {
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
  const plan = planFor(source, range.from, end);
  const report = reportFor(book, plan);
  return {
    source, book, accounts, comments, byChurch, spending, plan, report,
    forecast: forecastFor(source, sinceJanuary ?? book, end),
    held: treasury(book, source.rate),
    result: report.actualIn - report.actualOut,
    plannedResult: report.plannedIn - report.plannedOut,
    unexplained: book.unexplained.reduce((sum, row) => sum + Number(row.usd), 0),
  };
}
export type ReportData = Awaited<ReturnType<typeof loadReport>>;

/** How the figures are written, and the report in a few sentences. */
export function reportWords(data: ReportData, t: FinanceWords, locale: Locale) {
  const { report, result, plannedResult, held, book } = data;
  const names = new Map(data.source.projects.map((project) => [project.id, project.name]));
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const short = (value: number) => formatNumber(Math.round(value), locale);
  const signed = (value: number, format = usd) => `${value >= 0 ? "+" : "−"}${format(Math.abs(value))}`;
  const share = (actual: number, planned: number) => (planned > 0 && actual / planned < 20 ? `${formatNumber(Math.round((actual * 100) / planned), locale)}\u00a0%` : "—");
  const name = (key: string) => lineName(key, t, names);
  const widest = report.lines.filter((line) => line.planned > 0 && Math.abs(line.gap) > 0.5).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 3);
  const summary = [
    t(result >= 0 ? "report.sum.surplus" : "report.sum.deficit", { income: usd(report.actualIn), expense: usd(report.actualOut), result: usd(Math.abs(result)) }),
    report.hasBudget ? t("report.sum.budget", { income: usd(report.plannedIn), incomeShare: share(report.actualIn, report.plannedIn), expense: usd(report.plannedOut), expenseShare: share(report.actualOut, report.plannedOut), result: usd(plannedResult) }) : t("report.sum.noBudget"),
    report.hasBudget && widest.length > 0 ? t("report.sum.gaps", { list: widest.map((line) => `${name(line.key)} (${signed(line.gap)}, ${t(line.gap >= 0 ? "report.good" : "report.bad")})`).join(", ") }) : null,
    t("report.sum.cash", { before: usd(held.before), after: usd(held.after) }),
    book.unexplained.length > 0 ? t("report.sum.unexplained", { count: book.unexplained.length, amount: usd(data.unexplained) }) : null,
  ].filter((text): text is string => text !== null);
  return { usd, short, compact: (value: number) => `${short(value)}\u00a0USD`, signed, share, name, summary };
}

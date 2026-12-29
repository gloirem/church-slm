import "server-only";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import type { Align, Report, TableRow } from "@/lib/report/model";
import { cashSteps, gapSteps, monthsBetween, seriesFor, treasury, whyLine, type ReportLine } from "./book";
import { isRubric } from "./model";
import { whyText } from "./parts";
import { reportWords, type FinanceWords, type ReportData } from "./report-data";

/** The finance report as slides or pages, in the order of the church's own file. */
export function financeReportFile(data: ReportData, t: FinanceWords, locale: Locale, church: string, range: { from: string; to: string }, end: string, today: string): Report {
  const { report, book, forecast, held, result, plannedResult } = data;
  const { usd, signed, share, name, summary } = reportWords(data, t, locale);
  const day = (date: string) => formatShortDate(date, locale, "UTC");
  const period = t("reports.file.period", { from: day(range.from), to: day(range.to) });
  const numbers = (count: number): Align[] => ["left", ...Array<Align>(count).fill("right")];
  const red = (gap: number, planned: number) => (planned && gap < -0.5 ? { red: [3] } : {});
  const line = (row: ReportLine): TableRow => ({ cells: [name(row.key), report.hasBudget || row.planned ? usd(row.planned) : "—", usd(row.actual), row.planned ? signed(row.gap) : "—", share(row.actual, row.planned)], ...red(row.gap, row.planned) });
  const total = (label: string, planned: number, actual: number, gap: number, style: "total" | "result" = "total"): TableRow => ({ cells: [label, report.hasBudget ? usd(planned) : "—", usd(actual), report.hasBudget ? signed(gap) : "—", style === "result" ? "" : share(actual, planned)], style, ...(report.hasBudget && gap < -0.5 ? { red: [3] } : {}) });
  const group = (key: "in" | "out") => report.lines.filter((row) => row.group === key);
  const step = (row: { key: string; value: number; kind: "total" | "up" | "down" }) => ({ label: name(row.key), value: row.value, kind: row.kind });
  const byMonth = monthsBetween(range.from, end).length >= 2;
  const series = seriesFor(book, range.from, end);
  const month = (date: string) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  const byLine = (key: "in" | "out") => {
    const rows = group(key).filter((row) => row.actual > 0).sort((a, b) => b.actual - a.actual);
    return {
      type: "bars" as const,
      horizontal: true,
      labels: rows.map((row) => name(row.key)),
      series: [{ name: t("budgetPage.actual"), values: rows.map((row) => row.actual), tone: key }, ...(report.hasBudget ? [{ name: t("budgetPage.planned"), values: rows.map((row) => row.planned), tone: "quiet" as const }] : [])],
    };
  };
  const balance = (account: string, currency: string) => Number(book.balances.find((row) => row.account === account && row.currency === currency)?.after ?? 0);
  const rest = (planned: boolean, value: number) => (planned ? usd(value) : "—");
  const kpi = (label: string, actual: number, planned: number) => ({ label, value: usd(actual), note: report.hasBudget ? t("report.ofPlanned", { share: share(actual, planned), amount: usd(planned) }) : t("report.noBudget") });

  return {
    title: t("reports.title"),
    subtitle: period,
    lines: [t("reports.file.made", { date: day(today) }), data.source.rate > 0 ? t("reports.file.rate", { rate: formatNumber(data.source.rate, locale) }) : "", report.hasBudget && end < range.to ? t("report.until", { date: day(end) }) : ""].filter(Boolean),
    church,
    footer: `${church} · ${t("reports.title")} · ${period}`,
    cover: true,
    slides: [
      {
        title: t("report.summary"),
        rows: [
          {
            height: 1.6,
            parts: [
              {
                type: "kpis",
                items: [
                  { ...kpi(t("report.received"), report.actualIn, report.plannedIn), tone: "in" },
                  { ...kpi(t("report.spent"), report.actualOut, report.plannedOut), tone: "out" },
                  { label: t("kpi.result"), value: usd(result), note: report.hasBudget ? t("report.plannedHint", { amount: usd(plannedResult) }) : t(result >= 0 ? "kpi.surplus" : "kpi.deficit"), tone: "main" },
                  { label: t("report.cashEnd"), value: usd(held.after), note: t("report.overPeriod", { amount: signed(held.after - held.before) }), tone: "accent" },
                ],
              },
            ],
          },
          { parts: [{ type: "bullets", lines: summary }] },
        ],
      },
      { title: t("report.cashFlow"), rows: [{ parts: [{ type: "waterfall", steps: cashSteps(report, held.before, held.after).map(step), other: t("reports.file.other") }] }] },
      {
        title: t("report.table"),
        rows: [
          {
            parts: [
              {
                type: "table",
                head: [t("detail.line"), t("budgetPage.planned"), t("budgetPage.actual"), t("detail.gap"), t("budgetPage.share")],
                widths: [5, 1.9, 1.9, 1.9, 1.5],
                align: numbers(4),
                rows: [
                  ...group("in").map(line),
                  total(t("detail.summary.income"), report.plannedIn, report.actualIn, report.actualIn - report.plannedIn),
                  ...group("out").map(line),
                  total(t("detail.summary.expense"), report.plannedOut, report.actualOut, report.plannedOut - report.actualOut),
                  total(t("kpi.result"), plannedResult, result, result - plannedResult, "result"),
                ],
              },
            ],
          },
        ],
      },
      {
        title: t("reports.file.gaps"),
        rows: [
          {
            parts: [
              {
                type: "table",
                head: [t("detail.line"), t("detail.gap"), t("report.explanation"), t("report.commentLabel")],
                widths: [2.5, 1.6, 5.3, 2.8],
                align: ["left", "right", "left", "left"],
                small: [2, 3],
                rows: report.lines
                  .filter((row) => row.actual > 0.5 || row.planned > 0.5)
                  .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
                  .map((row) => ({ cells: [name(row.key), row.planned ? signed(row.gap) : "—", whyText(whyLine(row, book, range.from, end), t, locale), data.comments.get(row.key)?.body ?? ""], ...(row.planned && row.gap < -0.5 ? { red: [1] } : {}) })),
              },
            ],
          },
        ],
      },
      ...(report.hasBudget ? [{ title: t("report.gapFlow"), rows: [{ parts: [{ type: "waterfall" as const, steps: gapSteps(report).map(step), other: t("reports.file.other") }] }] }] : []),
      {
        title: t(byMonth ? "report.byMonth" : "report.byWeek"),
        rows: [{ parts: [{ type: "bars", labels: series.map((slot) => (byMonth ? month(slot.from) + (series.length > 12 ? ` ${slot.from.slice(2, 4)}` : "") : day(slot.from).slice(0, 5))), series: [{ name: t("income"), values: series.map((slot) => slot.income), tone: "in" }, { name: t("expense"), values: series.map((slot) => slot.expense), tone: "out" }] }] }],
      },
      { title: t("reports.file.byLine"), rows: [{ parts: [{ heading: t("report.byExpense"), ...byLine("out") }, { heading: t("report.byIncome"), ...byLine("in") }] }] },
      {
        title: t("reports.file.ahead"),
        rows: [
          {
            parts: [
              {
                heading: t("report.forecast", { year: forecast.year }),
                width: 1.45,
                type: "table",
                head: ["", t("budgetPage.actual"), t("report.rest"), t("report.expected"), t("report.yearBudget")],
                widths: [1.3, 1.5, 1.5, 1.5, 1.5],
                align: numbers(4),
                rows: [
                  { cells: [t("report.received"), usd(forecast.realIn), usd(forecast.restIn), usd(forecast.realIn + forecast.restIn), rest(forecast.hasBudget, forecast.budgetIn)] },
                  { cells: [t("report.spent"), usd(forecast.realOut), usd(forecast.restOut), usd(forecast.realOut + forecast.restOut), rest(forecast.hasBudget, forecast.budgetOut)] },
                  { cells: [t("kpi.result"), usd(forecast.realIn - forecast.realOut), usd(forecast.restIn - forecast.restOut), usd(forecast.realIn - forecast.realOut + forecast.restIn - forecast.restOut), rest(forecast.hasBudget, forecast.budgetIn - forecast.budgetOut)], style: "result" },
                ],
                note: forecast.hasBudget ? t("report.forecastBudget") : t("report.forecastPace", { year: forecast.year }),
              },
              {
                heading: t("report.boxes", { date: day(end) }),
                type: "table",
                head: [t("accounts.name"), "USD", "CDF", t("report.inDollars")],
                widths: [1.6, 1.1, 1.4, 1.2],
                align: numbers(3),
                rows: [
                  ...data.accounts.map((account) => ({ cells: [account.name, formatNumber(balance(account.id, "USD"), locale, 2), formatNumber(balance(account.id, "CDF"), locale, 0), formatNumber(treasury(book, data.source.rate, account.id).after, locale, 2)] })),
                  { cells: [t("budgetPage.total"), "", "", formatNumber(held.after, locale, 2)], style: "total" as const },
                ],
              },
            ],
          },
          ...(book.unexplained.length > 0 ? [{ height: 1.1, parts: [{ type: "alert" as const, title: t("report.sum.unexplained", { count: book.unexplained.length, amount: usd(data.unexplained) }), text: report.actualOut > 0 ? t("report.unexplainedShare", { share: share(data.unexplained, report.actualOut) }) : "" }] }] : []),
        ],
      },
      {
        title: t("reports.top"),
        rows: [
          {
            parts: [
              book.largest.length > 0
                ? {
                    type: "table",
                    head: [t("reports.file.date"), t("detail.line"), t("reports.file.detail"), t("reports.file.amount")],
                    widths: [1.3, 2.6, 6.6, 1.9],
                    align: ["left", "left", "left", "right"],
                    small: [2],
                    rows: book.largest.map((row) => ({ cells: [day(row.entry_date), row.rubric && isRubric(row.rubric) ? t(`rubrics.${row.rubric}`) : row.category, (row.note ?? "").slice(0, 160), formatMoney(Number(row.amount), row.currency === "CDF" ? "CDF" : "USD", locale)] })),
                  }
                : { type: "text", text: t("noEntries"), tone: "quiet" },
            ],
          },
        ],
      },
      ...(data.plan.activities.length > 0
        ? [
            {
              title: t("report.activities"),
              rows: [
                {
                  parts: [
                    {
                      type: "table" as const,
                      head: [t("reports.file.activity"), t("reports.file.date"), t("report.spent"), t("budgetPage.planned")],
                      widths: [6, 1.6, 2, 2],
                      align: ["left", "left", "right", "right"] as Align[],
                      rows: data.plan.activities.map((activity) => ({ cells: [activity.title, day(activity.starts_on), usd(data.spending.get(activity.id) ?? 0), usd(activity.expense)] })),
                    },
                  ],
                },
              ],
              pdfOnly: true,
            },
          ]
        : []),
    ],
  };
}

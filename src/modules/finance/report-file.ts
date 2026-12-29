import "server-only";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import type { Align, Report, TableRow } from "@/lib/report/model";
import { cashSteps, gapSteps, monthsBetween, seriesFor, treasury, whyLine, type ReportLine } from "./book";
import { barIn } from "@/modules/activities/model";
import { isRubric } from "./model";
import { whyText } from "./parts";
import { reportWords, type FinanceWords, type ReportData } from "./report-data";

/** The finance report as slides or pages, in the order of the church's own file. */
export function financeReportFile(data: ReportData, t: FinanceWords, locale: Locale, church: string, range: { from: string; to: string }, end: string, today: string): Report {
  const { report, book, forecast, held, result, plannedResult } = data;
  const { usd, compact, signed, share, name, summary } = reportWords(data, t, locale);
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
  const spent = group("out").filter((row) => row.actual > 0).sort((a, b) => b.actual - a.actual);
  const best = [...series].sort((a, b) => b.income - a.income)[0];
  const heaviest = [...series].sort((a, b) => b.expense - a.expense)[0];
  const slotName = (slot: (typeof series)[number]) => (byMonth ? new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(`${slot.from}T00:00:00Z`)) : day(slot.from).slice(0, 5));
  const lines = report.lines.filter((row) => row.actual > 0.5 || row.planned > 0.5).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  const planned = report.hasBudget;
  // Without a budget, a line that has nothing to say about itself is left out: its amount is already shown.
  const explained = lines.map((row) => ({ row, why: whyText(whyLine(row, book, range.from, end), t, locale, planned || row.planned > 0) })).filter(({ row, why }) => why || data.comments.get(row.key));
  const commented = lines.some((row) => data.comments.get(row.key));
  const months = {
    type: "bars" as const,
    labels: series.map((slot) => (byMonth ? month(slot.from) + (series.length > 12 ? ` ${slot.from.slice(2, 4)}` : "") : day(slot.from).slice(0, 5))),
    series: [{ name: t("income"), values: series.map((slot) => slot.income), tone: "in" as const }, { name: t("expense"), values: series.map((slot) => slot.expense), tone: "out" as const }],
  };
  const cash = { type: "area" as const, name: t("kpi.cash"), labels: book.line.map((point) => day(point.on).slice(0, 5)), values: book.line.map((point) => Number(point.usd)) };
  const top = [...book.line].sort((a, b) => Number(b.usd) - Number(a.usd))[0];
  const donut = (key: "in" | "out", sum: number) => ({ type: "donut" as const, items: group(key).map((row) => ({ label: name(row.key), value: row.actual })), centre: { value: compact(sum), label: t(key === "in" ? "report.received" : "report.spent") }, other: t("reports.file.other") });
  const first = (key: "in" | "out", sum: number) => {
    const [row] = group(key).filter((line) => line.actual > 0).sort((a, b) => b.actual - a.actual);
    return row ? { headline: t("reports.file.say.first", { name: name(row.key), share: share(row.actual, sum) }) } : {};
  };
  // A budget made of projects only says nothing about the whole year.
  const budgeted = report.hasBudget && forecast.hasBudget;
  const openMonths = series.map((slot) => book.unexplained.reduce((sum, row) => sum + (row.entry_date >= slot.from && row.entry_date <= slot.to ? Number(row.usd) : 0), 0));
  const justified = report.actualOut > 0 ? 100 - (data.unexplained * 100) / report.actualOut : 100;
  /** Without a budget there is nothing to compare: two lists with the share of each heading. */
  const plain = (key: "in" | "out", sum: number, label: string) => ({
    heading: t(key === "in" ? "report.byIncome" : "report.byExpense"),
    type: "table" as const,
    head: [t("detail.line"), t("reports.file.amount"), t("reports.file.share")],
    widths: [2.6, 1.6, 2.6],
    align: numbers(2),
    rows: [...group(key).filter((row) => row.actual > 0).sort((a, b) => b.actual - a.actual).map((row): TableRow => ({ cells: [name(row.key), usd(row.actual), share(row.actual, sum)], part: sum > 0 ? row.actual / sum : 0 })), { cells: [label, usd(sum), sum > 0 ? share(sum, sum) : "—"], style: "total" as const }],
  });
  const idle = range.from.slice(0, 4) === range.to.slice(0, 4) && data.plan.activities.every((activity) => activity.expense === 0 && !data.spending.get(activity.id));
  const kpi = (label: string, actual: number, planned: number) => ({ label, value: usd(actual), note: report.hasBudget ? t("report.ofPlanned", { share: share(actual, planned), amount: usd(planned) }) : t("report.noBudget") });

  return {
    title: t("reports.title"),
    subtitle: period,
    lines: [t("reports.file.made", { date: day(today) }), data.source.rate > 0 ? t("reports.file.rate", { rate: formatNumber(data.source.rate, locale) }) : "", report.hasBudget && end < range.to ? t("report.until", { date: day(end) }) : ""].filter(Boolean),
    church,
    footer: `${church} · ${t("reports.title")} · ${period}`,
    cover: true,
    mark: range.from.slice(0, 4) === range.to.slice(0, 4) ? range.from.slice(0, 4) : `${range.from.slice(0, 4)}–${range.to.slice(0, 4)}`,
    contents: t("reports.file.contents"),
    verses: (["steward", "giver", "firstfruits"] as const).map((key) => ({ text: t(`reports.file.verses.${key}`), from: t(`reports.file.verses.${key}From`) })),
    end: t("reports.file.end"),
    slides: [
      {
        title: t("reports.file.contents"),
        picture: true,
        slideOnly: true,
        rows: [{ height: 2, parts: [{ type: "text", text: "" }] }, { parts: [{ type: "contents", items: (["summary", "lines", "time", "ahead"] as const).map((key) => ({ title: t(`reports.file.parts.${key}`), text: t(`reports.file.parts.${key}Body`) })) }] }],
      },
      {
        title: t("report.summary"),
        page: "strip",
        headline: t(result >= 0 ? "reports.file.say.surplus" : "reports.file.say.deficit", { amount: compact(Math.abs(result)) }),
        rows: [
          {
            height: 1.8,
            parts: [
              {
                type: "kpis",
                items: [
                  { ...kpi(t("report.received"), report.actualIn, report.plannedIn), tone: "in", icon: "in" },
                  { ...kpi(t("report.spent"), report.actualOut, report.plannedOut), tone: "out", icon: "out" },
                  { label: t("kpi.result"), value: usd(result), note: report.hasBudget ? t("report.plannedHint", { amount: usd(plannedResult) }) : t(result >= 0 ? "kpi.surplus" : "kpi.deficit"), tone: "main", hero: true, icon: "result" },
                  { label: t("report.cashEnd"), value: usd(held.after), note: t("report.overPeriod", { amount: signed(held.after - held.before) }), tone: "accent", icon: "cash" },
                ],
              },
            ],
          },
          { parts: [{ type: "bullets", lines: summary }, { ...cash, heading: t("reports.file.cashLine"), width: 1.25 }, { ...months, heading: t(byMonth ? "report.byMonth" : "report.byWeek"), pdfOnly: true }] },
        ],
      },
      ...(report.actualIn > 0 && report.actualOut > 0 ? [{ title: t("reports.file.lists"), headline: t("reports.file.say.lists", { income: compact(report.actualIn), expense: compact(report.actualOut) }), page: "split" as const, pdfOnly: true, rows: [{ parts: [{ ...donut("in", report.actualIn), heading: t("report.byIncome") }, { ...donut("out", report.actualOut), heading: t("report.byExpense") }] }] }] : []),
      ...(report.actualIn > 0 ? [{ title: t("report.byIncome"), ...first("in", report.actualIn), slideOnly: true, rows: [{ parts: [donut("in", report.actualIn)] }] }] : []),
      ...(report.actualOut > 0 ? [{ title: t("report.byExpense"), ...first("out", report.actualOut), slideOnly: true, rows: [{ parts: [donut("out", report.actualOut)] }] }] : []),
      { title: t("report.cashFlow"), headline: t("reports.file.say.cash", { before: compact(held.before), after: compact(held.after) }), rows: [{ parts: [{ type: "waterfall", steps: cashSteps(report, held.before, held.after).map(step), other: t("reports.file.other") }] }] },
      report.hasBudget
        ? {
        title: t("report.table"), headline: t("reports.file.say.budget", { income: share(report.actualIn, report.plannedIn), expense: share(report.actualOut, report.plannedOut) }),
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
      }
        : { title: t("reports.file.exact"), pdfOnly: true, rows: [{ parts: [plain("in", report.actualIn, t("detail.summary.income")), plain("out", report.actualOut, t("detail.summary.expense"))] }] },
      {
        title: t(planned ? "reports.file.gaps" : "reports.file.inside"),
        rows: [
          {
            parts: [
              {
                type: "table",
                head: [t("detail.line"), ...(planned ? [t("detail.gap")] : []), t("report.explanation"), ...(commented ? [t("report.commentLabel")] : [])],
                widths: [2.6, ...(planned ? [1.6] : []), commented ? 5 : 7.5, ...(commented ? [2.9] : [])],
                align: ["left", ...(planned ? ["right" as const] : []), "left", ...(commented ? ["left" as const] : [])],
                small: planned ? [2, 3] : [1, 2],
                rows: explained.map(({ row, why }) => ({
                  cells: [name(row.key), ...(planned ? [row.planned ? signed(row.gap) : "—"] : []), why, ...(commented ? [data.comments.get(row.key)?.body ?? ""] : [])],
                  ...(planned && row.planned && row.gap < -0.5 ? { red: [1] } : {}),
                })),
              },
            ],
          },
        ],
      },
      ...(report.hasBudget ? [{ title: t("report.gapFlow"), headline: t("reports.file.say.result", { planned: compact(plannedResult), actual: compact(result) }), rows: [{ parts: [{ type: "waterfall" as const, steps: gapSteps(report).map(step), other: t("reports.file.other") }] }] }] : []),
      {
        title: t(byMonth ? "report.byMonth" : "report.byWeek"),
        slideOnly: true,
        ...(byMonth && best && heaviest && best.income > 0 && heaviest.expense > 0 ? { headline: t("reports.file.say.months", { best: slotName(best).replace(/^./, (letter) => letter.toUpperCase()), heaviest: slotName(heaviest) }) } : {}),
        rows: [{ parts: [{ ...months, line: { name: t("reports.file.net"), values: series.map((slot) => slot.income - slot.expense) } }] }],
      },
      ...(top && book.line.length > 2 ? [{ title: t("reports.file.cashLine"), headline: t("reports.file.say.peak", { amount: compact(Number(top.usd)), date: day(top.on) }), slideOnly: true, rows: [{ parts: [cash] }] }] : []),
      ...(report.hasBudget ? [{ title: t("reports.file.byLine"), ...(spent.length > 2 ? { headline: t("reports.file.say.lines", { first: name(spent[0].key), second: name(spent[1].key), share: share(spent[0].actual + spent[1].actual, report.actualOut) }) } : {}), rows: [{ parts: [{ heading: t("report.byExpense"), ...byLine("out") }, { heading: t("report.byIncome"), ...byLine("in") }] }] }] : []),
      {
        title: t("reports.file.ahead"),
        page: "band",
        headline: t("reports.file.say.ahead", { amount: compact(forecast.realIn - forecast.realOut + forecast.restIn - forecast.restOut) }),
        rows: [
          {
            parts: [
              {
                heading: t("report.forecast", { year: forecast.year }),
                type: "bars",
                labels: [t("budgetPage.actual"), t("report.expected"), ...(budgeted ? [t("report.yearBudget")] : [])],
                series: [
                  { name: t("report.received"), values: [forecast.realIn, forecast.realIn + forecast.restIn, ...(budgeted ? [forecast.budgetIn] : [])], tone: "in" },
                  { name: t("report.spent"), values: [forecast.realOut, forecast.realOut + forecast.restOut, ...(budgeted ? [forecast.budgetOut] : [])], tone: "out" },
                ],
              },
              { type: "donut", items: data.accounts.map((account) => ({ label: account.name, value: treasury(book, data.source.rate, account.id).after })), centre: { value: compact(held.after), label: t("kpi.cash") }, other: t("reports.file.other"), heading: t("reports.file.where"), width: 1.25 },
            ],
          },
        ],
      },
      {
        title: t("reports.file.aheadTable"),
        rows: [
          {
            parts: [
              {
                heading: t("report.forecast", { year: forecast.year }),
                width: 1.4,
                type: "table",
                head: ["", t("budgetPage.actual"), t("report.rest"), t("report.expected"), t("report.yearBudget")],
                widths: [1.4, 1.5, 1.45, 1.5, 1.45],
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
                widths: [2, 1.1, 1.3, 1.2],
                align: numbers(3),
                rows: [
                  ...data.accounts.map((account) => ({ cells: [account.name, formatNumber(balance(account.id, "USD"), locale, 2), formatNumber(balance(account.id, "CDF"), locale, 0), formatNumber(treasury(book, data.source.rate, account.id).after, locale, 2)] })),
                  { cells: [t("budgetPage.total"), "", "", formatNumber(held.after, locale, 2)], style: "total" as const },
                ],
              },
            ],
          },
        ],
      },
      {
        title: t("reports.file.justified"),
        headline: book.unexplained.length > 0 ? t("report.sum.unexplained", { count: book.unexplained.length, amount: compact(data.unexplained) }) : t("reports.file.say.justified"),
        page: "band",
        rows: [
          {
            parts: [
              { type: "ring", percent: justified, good: justified >= 90, label: t("reports.file.withReason"), note: t("reports.file.withReasonNote", { amount: usd(report.actualOut - data.unexplained), total: usd(report.actualOut) }) },
              { heading: t(byMonth ? "reports.file.openByMonth" : "reports.file.openByWeek"), width: 1.9, slideOnly: book.unexplained.length === 0, type: "bars", labels: months.labels, series: [{ name: t("reports.unjustified"), values: openMonths, tone: "out" }] },
            ],
          },
        ],
      },
      {
        title: t("reports.top"),
        ...(book.largest.length > 1 && report.actualOut > 0 ? { headline: t("reports.file.say.top", { amount: compact(book.largest.reduce((sum, row) => sum + Number(row.usd), 0)), share: share(book.largest.reduce((sum, row) => sum + Number(row.usd), 0), report.actualOut) }) } : {}),
        rows: [
          {
            parts: [
              book.largest.length > 0
                ? {
                    type: "table",
                    head: [t("reports.file.date"), t("detail.line"), t("reports.file.detail"), t("reports.file.amount")],
                    widths: [1.7, 2.8, 6, 2],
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
                    // Nothing spent and nothing planned: the year at a glance says more than a list of zeros.
                    idle
                      ? {
                          type: "timeline" as const,
                          dated: true,
                          months: Array.from({ length: 12 }, (_, index) => month(`${range.from.slice(0, 4)}-${String(index + 1).padStart(2, "0")}-01`)),
                          rows: data.plan.activities.map((activity, index, all) => ({ label: activity.title, note: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${activity.starts_on}T00:00:00Z`)), ...barIn(Number(range.from.slice(0, 4)), activity.starts_on, activity.starts_on), color: "", part: all.length > 1 ? index / (all.length - 1) : 0 })),
                          key: [],
                        }
                      :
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

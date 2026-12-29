import { Fragment, type ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { BarPairs, HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatNumber, formatShortDate, formatTime } from "@/lib/format";
import { Dot, period } from "@/modules/activities/views";
import { addDays, daysBetween, isCategory, sumLines, yearOf } from "@/modules/activities/model";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { STEP_KEYS } from "@/modules/finance/model";
import { lineName } from "@/modules/finance/parts";
import { PrintButton } from "@/modules/finance/print-button";
import { HEADINGS } from "@/modules/social/model";
import { addNote, removeNote } from "./direction-actions";
import { barTone, explain, titheView, yearView, type BudgetBar, type Note, type SocialView } from "./direction";
import { BalanceChart, BudgetBars, TitheChart } from "./direction-charts";
import type { DirectionData } from "./direction-queries";
import type { GovContext } from "./views";

const ACTIVITY_TABLES = ["fin_entries", "fin_requests", "fin_recurring_items", "fin_budget_lines", "fin_projects", "fin_pledges", "fin_accounts", "fin_exchange_rates", "fin_settings", "fin_closings", "fin_counts", "social_cases", "social_aids", "social_income", "social_beneficiaries", "social_stock_moves", "social_budgets", "social_partners"] as const;
const isTable = (value: string): value is (typeof ACTIVITY_TABLES)[number] => (ACTIVITY_TABLES as readonly string[]).includes(value);
const CASE_TYPES = ["urgent", "bereavement", "medical", "widow", "orphan", "prisoner", "disaster", "in_kind", "schooling", "livelihood"] as const;
const OPEN = ["registered", "assessed", "in_decision", "deferred", "granted", "paid"] as const;
const SECTIONS = ["figures", "remarks", "waiting", "charts", "activities", "members", "recent", "notes"] as const;

/** One page for the leadership: the year's figures, what they mean, what waits for a decision. */
export async function DirectionView({ context, data, year }: { context: GovContext; data: DirectionData; year: number }) {
  const [t, f, s, g, a] = await Promise.all([getTranslations("direction"), getTranslations("finance"), getTranslations("social"), getTranslations("governance"), getTranslations("activities")]);
  const { access, locale, today, timeZone, formLabels } = context;
  const tag = locale === "fr" ? "fr-FR" : "en-GB";
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const round = (value: number) => `${formatNumber(Math.round(value), locale)}\u00a0USD`;
  const money = (value: number, currency: string) => formatMoney(value, currency === "CDF" ? "CDF" : "USD", locale);
  const short = (value: number) => (Math.abs(value) >= 1000 ? `${new Intl.NumberFormat(tag, { maximumFractionDigits: Math.abs(value) >= 10000 ? 0 : 1 }).format(value / 1000)}\u00a0k` : formatNumber(Math.round(value), locale));
  const month = (index: number, style: "long" | "short") => new Intl.DateTimeFormat(tag, { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(2026, index % 12, 1)));
  const slot = (index: number) => `${month(index, "short").replace(".", "")}${index >= 12 ? ` ${String(year + 1).slice(2)}` : ""}`;
  const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  const { source, totals, figures } = data;
  const view = yearView(year, today, data.book, data.report, source, figures?.tithes ?? []);
  const tithes = titheView(view);
  const projects = new Map(source.projects.map((project) => [project.id, project.name]));
  const name = (key: string) => lineName(key, f, projects);
  const inUsd = (amount: number, currency: string) => (currency === "USD" ? amount : source.rate > 0 ? amount / source.rate : 0);
  const held = { usd: sum(data.accounts.map((account) => Number(account.usd))), cdf: sum(data.accounts.map((account) => Number(account.cdf))) };
  const requestsUsd = sum(data.requests.map((request) => inUsd(request.amount, request.currency)));
  const result = view.income - view.expense;
  const waiting = data.requests.length + data.pending.count + data.cases.length + (figures?.social_waiting ?? 0);
  const social: SocialView | null = totals
    ? { fund: totals.fund_account === null ? null : Number(totals.balance_usd ?? 0) + inUsd(Number(totals.balance_cdf ?? 0), "CDF"), spent: Number(totals.spent_usd), budget: totals.budget_usd === null ? null : Number(totals.budget_usd), open: figures?.cases_open ?? null, helped: figures?.beneficiaries ?? null }
    : null;
  const yearPlan = data.report.plan;
  const socialItems = yearPlan.items.filter((row) => row.item.rubric === "social");
  const notes = explain(
    view,
    social,
    { envelope: yearPlan.envelopes.social ?? 0, recurring: sum(socialItems.map((row) => row.usd)), items: socialItems.map((row) => row.item.label) },
    data.requests.map((request) => ({ reference: request.reference, usd: inUsd(request.amount, request.currency), asked_on: request.created_at.slice(0, 10) })),
    source.rate,
    today,
  );

  const strong = (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>;
  const budgetPart = (share: number | null, planned: number) => (planned ? t("remarks.ofBudget", { percent: share ?? 0, amount: round(planned) }) : "");
  const list = (rows: BudgetBar[], how: (row: BudgetBar) => string) => rows.map((row) => `${name(row.key)} (${how(row)})`).join(", ");
  const noteText = (note: Note): ReactNode => {
    switch (note.key) {
      case "totals":
        return t.rich(note.result >= 0 ? "remarks.totalsPlus" : "remarks.totalsMinus", { b: strong, year, until: view.current ? t("remarks.until", { date: formatShortDate(today, locale, "UTC") }) : "", income: usd(note.income), incomeShare: budgetPart(note.percentIn, note.plannedIn), expense: usd(note.expense), expenseShare: budgetPart(note.percentOut, note.plannedOut), result: usd(Math.abs(note.result)) });
      case "fast":
        return t("remarks.fast", { used: note.used, lived: note.lived });
      case "peaks":
        return t.rich("remarks.peaks", { b: strong, bestIn: month(note.bestIn, "long"), bestInUsd: usd(note.bestInUsd), topOut: month(note.topOut, "long"), topOutUsd: usd(note.topOutUsd) });
      case "negative":
        return t("remarks.negative", { months: note.months.map((index) => month(index, "long")).join(", ") });
      case "lastMonth":
        return t.rich(note.percent >= 0 ? "remarks.lastUp" : "remarks.lastDown", { b: strong, month: month(note.month, "long"), percent: Math.abs(note.percent), before: month(note.month - 1, "long") });
      case "nothing":
        return `${t("remarks.nothing", { year })}${note.plannedIn || note.plannedOut ? ` ${t("remarks.nothingBudget", { year, income: round(note.plannedIn), expense: round(note.plannedOut) })}` : ""}`;
      case "over":
        return t("remarks.over", { list: list(note.rows, (row) => `${percent(row.actual, row.planned)} %, +${round(row.actual - row.planned)}`) });
      case "near":
        return t("remarks.near", { list: list(note.rows, (row) => `${percent(row.actual, row.planned)} %`) });
      case "unbudgeted":
        return t("remarks.unbudgeted", { list: list(note.rows, (row) => round(row.actual)) });
      case "unassigned":
        return t("remarks.unassigned", { amount: usd(note.usd) });
      case "noBudget":
        return t("remarks.noBudget", { year });
      case "social": {
        const { fund, spent, budget, open, helped } = note.social;
        return (
          <>
            {fund === null ? t("remarks.socialNoFund") : t.rich("remarks.socialFund", { b: strong, amount: usd(fund) })}{" "}
            {t.rich("remarks.socialSpent", { b: strong, year, amount: usd(spent), budget: budget === null ? "" : t("remarks.socialBudget", { amount: round(budget), percent: percent(spent, budget) ?? 0 }) })}
            {open !== null && helped !== null && ` ${t("remarks.socialPeople", { open, helped })}`}
          </>
        );
      }
      case "socialGap":
        return t("remarks.socialGap", { social: round(note.social), finance: round(note.finance), detail: note.recurring ? t("remarks.socialGapDetail", { envelope: round(note.envelope), recurring: round(note.recurring), items: note.items.join(", ") }) : "" });
      case "socialNegative":
        return t("remarks.socialNegative");
      case "requests":
        return t.rich("remarks.requests", { b: strong, count: note.count, amount: usd(note.usd), oldest: note.oldest, days: note.days });
      case "rate":
        return t("remarks.rate", { rate: formatNumber(note.rate, locale) });
    }
  };

  const barsOf = (rows: BudgetBar[]) => {
    const shown = rows.filter((row) => (view.hasBudget && row.planned) || row.actual);
    const budgeted = shown.some((row) => row.planned && view.hasBudget);
    const widest = Math.max(1, ...shown.map((row) => row.actual));
    return {
      budgeted,
      rows: shown.map((row) => {
        const share = budgeted && row.planned ? percent(row.actual, row.planned) : null;
        return { label: name(row.key), width: share ?? (budgeted ? 0 : (row.actual / widest) * 100), value: share === null ? (row.actual ? round(row.actual) : "—") : `${share} %`, detail: budgeted ? (row.planned ? t("charts.realOf", { actual: usd(row.actual), planned: usd(row.planned) }) : t("charts.noPlan", { actual: usd(row.actual) })) : undefined, tone: share === null ? ("plain" as const) : barTone(row) };
      }),
    };
  };
  const spentBars = barsOf(view.headings);
  const givenBars = barsOf(view.contributions);

  // Activities: this year's budget, or next year's when this one has none.
  const all = data.activities;
  const linesOf = (id: string) => data.parts.lines.filter((line) => line.activity_id === id);
  const summary = (of: number) => {
    const rows = (all ?? []).filter((activity) => yearOf(activity) === of);
    const lines = rows.flatMap((activity) => linesOf(activity.id));
    return { year: of, count: rows.length, proposed: rows.filter((activity) => activity.proposed).length, expense: sumLines(lines, "out"), income: sumLines(lines, "in") };
  };
  let calendar = summary(year);
  if (!calendar.expense && summary(year + 1).expense) calendar = summary(year + 1);
  const envelope = source.lines.find((line) => line.year === calendar.year && line.direction === "out" && line.key === "prog")?.amount ?? 0;
  const upcoming = (all ?? []).filter((activity) => activity.ends_on >= today).slice(0, 4);
  const titleOf = new Map((all ?? []).map((activity) => [activity.id, activity]));
  const open = data.parts.tasks.filter((task) => !task.done_on && task.due_on).sort((x, y) => x.due_on!.localeCompare(y.due_on!));
  const late = open.filter((task) => task.due_on! < today);
  const soon = open.filter((task) => task.due_on! >= today && task.due_on! <= addDays(today, 7) && titleOf.get(task.activity_id)?.status !== "done");
  const taskRow = (task: (typeof open)[number]) => (
    <Row key={task.id} title={task.label} note={`${titleOf.get(task.activity_id)?.title ?? ""} · ${task.owner ?? t("activities.nobody")} · ${t("activities.due", { date: formatShortDate(task.due_on!, locale, "UTC") })}`} href={`/app/activities/${task.activity_id}`} open={t("open")} />
  );

  const people = data.people;
  const here = (people ?? []).filter((person) => person.state !== "moved" && person.state !== "deceased");
  const thisYear = today.slice(0, 4);
  const incomplete = (people ?? []).filter((person) => person.missing.length > 0).length;
  const canWrite = access.can("direction.write");
  const section = (key: (typeof SECTIONS)[number]) => ({ id: `dir-${key}`, className: "flex scroll-mt-24 flex-col gap-4" });
  const heading = (key: (typeof SECTIONS)[number]) => <h2 className="font-display text-h2 font-bold text-neutral-900">{t(`sections.${key}`)}</h2>;
  const shown = SECTIONS.filter((key) => (key === "activities" ? all !== null : key === "members" ? people !== null : true));
  const accountRows = totals ? null : <p className="text-body-sm text-neutral-600">{t("charts.noSocial")}</p>;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("yearLabel")} className="flex flex-wrap gap-2 print:hidden">
          {data.years.map((value) => (
            <Link key={value} href={`/app/reports?tab=direction&year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-10 px-4 py-1")}>{value}</Link>
          ))}
        </nav>
        <PrintButton label={t("print")} />
        <p className="w-full text-body-sm text-neutral-600">{t("scope", { year, until: view.current ? t("remarks.until", { date: formatShortDate(today, locale, "UTC") }) : "" })}</p>
      </div>
      <nav aria-label={t("sectionsLabel")} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 print:hidden">
        {shown.map((key) => (
          <a key={key} href={`#dir-${key}`} className="shrink-0 rounded-full border border-neutral-200 px-3 py-2 text-body-sm font-medium whitespace-nowrap text-neutral-700 hover:border-neutral-400">
            {t(`sections.${key}`)}{key === "waiting" && waiting > 0 ? ` (${waiting})` : ""}
          </a>
        ))}
      </nav>

      <section {...section("figures")} aria-label={t("sections.figures")}>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Kpi label={t("figures.held")} value={usd(held.usd + inUsd(held.cdf, "CDF"))} note={`${usd(held.usd)} · ${money(held.cdf, "CDF")}`} />
          <Kpi label={t("figures.income", { year })} value={usd(view.income)} note={view.plannedIn ? t("figures.ofBudget", { percent: percent(view.usedIn, view.plannedIn) ?? 0, amount: round(view.plannedIn) }) : t("figures.noBudget")} />
          <Kpi label={t("figures.expense", { year })} value={usd(view.expense)} note={view.plannedOut ? t("figures.ofBudget", { percent: percent(view.usedOut, view.plannedOut) ?? 0, amount: round(view.plannedOut) }) : t("figures.noBudget")} />
          <Kpi label={t("figures.result", { year })} value={usd(result)} note={t(result > 0 ? "figures.surplus" : result < 0 ? "figures.deficit" : "figures.even")} tone={result > 0 ? "good" : result < 0 ? "bad" : "neutral"} />
          <Kpi label={t("figures.fund")} value={social?.fund == null ? null : usd(social.fund)} note={social ? (social.fund === null ? t("figures.fundMissing") : t("figures.aid", { year, amount: usd(social.spent) })) : t("figures.noSocial")} />
          <Kpi label={t("figures.waiting")} value={formatNumber(waiting, locale)} note={data.requests.length > 0 ? t("figures.requests", { amount: usd(requestsUsd) }) : t("figures.noRequest")} tone={waiting > 0 ? "warn" : "neutral"} />
        </dl>
      </section>

      <section {...section("remarks")}>
        {heading("remarks")}
        <ul className="flex flex-col gap-2">
          {notes.map((note, index) => (
            <li key={index} className={`rounded-lg border-l-4 px-4 py-3 text-body-sm text-neutral-900 ${note.tone === "alert" ? "border-danger bg-danger-soft" : note.tone === "watch" ? "border-warning bg-warning-soft" : "border-neutral-300 bg-neutral-0"}`}>
              {note.tone !== "plain" && <span className="sr-only">{t(`remarks.${note.tone}`)} </span>}
              {noteText(note)}
            </li>
          ))}
        </ul>
      </section>

      <section {...section("waiting")}>
        {heading("waiting")}
        <Panel>
          {waiting === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("waiting.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.requests.map((request) => (
                <Row
                  key={request.id}
                  tag={t("finance")}
                  title={`${request.reference} · ${request.subject}`}
                  note={[
                    request.status === "authorized" ? t("waiting.toPay") : t("waiting.toSign", { step: f(`steps.${STEP_KEYS[request.circuit[request.step] ?? 0] ?? "council"}`) }),
                    data.accounts.find((account) => account.id === request.account_id)?.name,
                    t("waiting.since", { days: Math.max(0, daysBetween(request.created_at.slice(0, 10), today)) }),
                    request.due_on ? f("requests.due", { date: formatShortDate(request.due_on, locale, "UTC") }) : null,
                  ].filter(Boolean).join(" · ")}
                  value={money(request.amount, request.currency)}
                  href={`/app/finance/requests?f=${request.status === "authorized" ? "authorized" : "in_progress"}`}
                  open={t("open")}
                />
              ))}
              {data.pending.count > 0 && <Row tag={t("finance")} title={t("waiting.entries", { count: data.pending.count })} note={`${data.pending.first.map((entry) => `${entry.category} ${money(entry.amount, entry.currency)}`).join(" · ")}${data.pending.count > 3 ? " …" : ""}`} href="/app/finance/entries?status=pending" open={t("open")} />}
              {data.cases.map((row) => (
                <Row key={row.id} tag={t("social")} title={`${row.number} · ${CASE_TYPES.includes(row.type as "urgent") ? s(`types.${row.type as "urgent"}`) : row.type}`} note={`${OPEN.includes(row.status as "paid") ? s(`statuses.${row.status as "paid"}`) : row.status} · ${t("waiting.opened", { date: formatShortDate(row.opened_on, locale, "UTC") })}`} href={`/app/social/${row.id}`} open={t("open")} />
              ))}
              {(figures?.social_waiting ?? 0) > 0 && <Row tag={t("social")} title={t("waiting.fund", { count: figures!.social_waiting })} href="/app/social?tab=fund" open={t("open")} />}
            </ul>
          )}
          <p className="text-caption text-neutral-600 print:hidden">{t("waiting.note")}</p>
        </Panel>
      </section>

      <section {...section("charts")}>
        {heading("charts")}
        <Panel
          title={t("charts.tithes", { year })}
          description={tithes.total ? t("charts.tithesLine", { total: usd(tithes.total), budget: tithes.budget ? t("charts.tithesBudget", { percent: percent(tithes.total, tithes.budget) ?? 0, amount: round(tithes.budget) }) : "", average: usd(tithes.average), full: view.current ? t("charts.fullMonths") : "", best: month(tithes.best, "long") }) : t("charts.tithesNone", { year, budget: tithes.budget ? t("charts.tithesNoneBudget", { amount: round(tithes.budget) }) : "" })}
        >
          {tithes.total > 0 && (
            <>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-neutral-600">
            <Key color="var(--color-success)">▲ {t("charts.above")}</Key>
            <Key color="var(--color-danger)">▼ {t("charts.below")}</Key>
            {tithes.running >= 0 && <Key color="var(--color-neutral-400)">{t("charts.running")}</Key>}
            {tithes.average > 0 && <Key color="var(--color-neutral-900)" line>{t("charts.average", { amount: usd(tithes.average) })}</Key>}
            {tithes.trend && <Key color="var(--chart-5)" line>{t("charts.trendKey")}</Key>}
          </ul>
          {tithes.trend && (
            <p className="text-body-sm text-neutral-900">
              {t.rich(tithes.trend.slope >= 0 ? "charts.trendUp" : "charts.trendDown", { b: strong, amount: usd(Math.abs(tithes.trend.slope)) })}{" "}
              {t.rich("charts.trendAhead", { b: strong, months: tithes.trend.months.map((row) => slot(row.index)).join(", "), total: usd(tithes.trend.sum), each: usd(tithes.trend.sum / 6), spread: usd(tithes.trend.spread) })}
            </p>
          )}
          <TitheChart
            view={tithes}
            names={slot}
            short={short}
            words={{
              chart: t("charts.tithes", { year }), gaps: t("charts.gaps"), forecast: t("charts.forecast"), average: t("charts.averageShort"), running: t("charts.runningShort"),
              month: (index) => {
                const row = view.months[index];
                const gap = tithes.average && row.tithe ? row.tithe - tithes.average : 0;
                return [month(index, "long"), `${usd(row.tithe)} (${usd(row.titheUsd)} + ${money(row.titheCdf, "CDF")})`, gap ? t("charts.gap", { amount: `${gap >= 0 ? "+" : "−"}${usd(Math.abs(gap))}` }) : null, row.titheBudget ? t("charts.monthBudget", { amount: usd(row.titheBudget) }) : null].filter(Boolean).join("\n");
              },
              forecastMonth: (index) => {
                const row = tithes.trend!.months.find((entry) => entry.index === index)!;
                return [slot(index), t("charts.forecastOf", { amount: usd(row.value), low: usd(Math.max(0, row.value - tithes.trend!.spread)), high: usd(row.value + tithes.trend!.spread) }), index === tithes.running ? t("charts.already", { amount: usd(tithes.values[index]) }) : null].filter(Boolean).join("\n");
              },
            }}
          />
            </>
          )}
          <Numbers label={t("charts.numbers")}>
            <Table
              head={[t("charts.month"), "USD", "CDF", t("charts.totalUsd"), t("charts.gapHead"), ...(tithes.budget ? [t("charts.budget")] : [])]}
              rows={view.months.map((row, index) => {
                const gap = tithes.average && row.tithe ? row.tithe - tithes.average : 0;
                return [month(index, "long"), usd(row.titheUsd), money(row.titheCdf, "CDF"), usd(row.tithe), gap ? `${gap >= 0 ? "▲ +" : "▼ −"}${usd(Math.abs(gap))} (${gap >= 0 ? "+" : "−"}${Math.abs(Math.round((gap / tithes.average) * 100))} %)` : "—", ...(tithes.budget ? [usd(row.titheBudget)] : [])];
              })}
              foot={[t("charts.total"), usd(sum(view.months.map((row) => row.titheUsd))), money(sum(view.months.map((row) => row.titheCdf)), "CDF"), usd(tithes.total), t("charts.averageOf", { amount: usd(tithes.average) }), ...(tithes.budget ? [usd(tithes.budget)] : [])]}
            />
          </Numbers>
        </Panel>

        <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("charts.flows", { year })} description={t("charts.flowsBody")}>
            <BarPairs label={t("charts.flows", { year })} names={[f("income"), f("expense")]} format={short} data={view.months.map((row, index) => ({ label: slot(index), a: row.income, b: row.expense }))} />
            <Numbers label={t("charts.numbers")}>
              <Table head={[t("charts.month"), f("income"), f("expense"), t("charts.result")]} rows={view.months.map((row, index) => [month(index, "long"), usd(row.income), usd(row.expense), usd(row.income - row.expense)])} foot={[t("charts.total"), usd(view.income), usd(view.expense), usd(result)]} />
            </Numbers>
          </Panel>
          <Panel title={t("charts.balance", { year })} description={t("charts.balanceBody")}>
            {view.balances.length === 0 ? <p className="text-body-sm text-neutral-600">{t("charts.empty")}</p> : <BalanceChart values={view.balances} names={Array.from({ length: 12 }, (_, index) => slot(index))} short={short} label={t("charts.balance", { year })} last={round(view.balances[view.balances.length - 1])} />}
          </Panel>
          <Panel title={t("charts.headings", { year })} description={spentBars.budgeted ? t("charts.headingsBody") : t("charts.compared")}>
            {spentBars.rows.length === 0 ? <p className="text-body-sm text-neutral-600">{t("charts.empty")}</p> : <BudgetBars rows={spentBars.rows} />}
          </Panel>
          <Panel title={t("charts.contributions", { year })} description={givenBars.budgeted ? t("charts.contributionsBody") : t("charts.compared")}>
            {givenBars.rows.length === 0 ? <p className="text-body-sm text-neutral-600">{t("charts.empty")}</p> : <BudgetBars rows={givenBars.rows} />}
          </Panel>
          <Panel title={t("charts.social", { year })} description={totals ? `${t("charts.socialBody", { amount: usd(Number(totals.spent_usd)), count: totals.payments })}${totals.budget_usd === null ? "" : ` · ${t("charts.socialBudget", { amount: round(Number(totals.budget_usd)) })}`}` : undefined}>
            {accountRows}
            {totals && Number(totals.spent_usd) === 0 && <p className="text-body-sm text-neutral-600">{t("charts.socialNone")}</p>}
            {totals && Number(totals.spent_usd) > 0 && (
              <>
                <ul className="flex h-36 items-end gap-1.5" aria-label={t("charts.social", { year })}>
                  {(figures?.social_months ?? []).map((value, index) => (
                    <li key={index} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${month(index, "long")} : ${usd(Number(value))}`}>
                      <span className="w-full max-w-7 rounded-t" style={{ height: `${(Number(value) / Math.max(1, ...figures!.social_months.map(Number))) * 75}%`, background: "var(--chart-5)" }} />
                      <span aria-hidden="true" className="text-caption text-neutral-600"><span className="sm:hidden">{slot(index).charAt(0).toUpperCase()}</span><span className="hidden sm:inline">{slot(index)}</span></span>
                    </li>
                  ))}
                </ul>
                <HBars format={usd} rows={HEADINGS.filter((key) => Number(totals.by_heading[key] ?? 0) > 0).map((key) => ({ label: s(`headings.${key}`), value: Number(totals.by_heading[key]), of: Number(totals.spent_usd), hint: `${percent(Number(totals.by_heading[key]), Number(totals.spent_usd))} %` }))} />
              </>
            )}
          </Panel>
          <Panel title={t("charts.accounts")} description={t("charts.accountsBody", { date: formatShortDate(today, locale, "UTC") })}>
            <Table head={[f("accounts.name"), "USD", "CDF"]} rows={data.accounts.map((account) => [account.name, usd(Number(account.usd)), money(Number(account.cdf), "CDF")])} foot={[t("charts.total"), usd(held.usd), money(held.cdf, "CDF")]} />
            {data.projects.length > 0 && (
              <>
                <h4 className="text-body font-semibold text-neutral-900">{t("charts.projects")}</h4>
                <BudgetBars
                  rows={data.projects.map((project) => {
                    const share = percent(Number(project.collected), Number(project.target)) ?? 0;
                    return { label: project.name, width: share, value: `${share} %`, tone: "plain" as const, detail: t("charts.projectLine", { collected: money(Number(project.collected), project.currency), target: money(Number(project.target), project.currency), pledged: money(sum(project.pledges.map((pledge) => Number(pledge.amount))), project.currency), progress: project.progress }) };
                  })}
                />
              </>
            )}
          </Panel>
        </div>
      </section>

      {all !== null && (
        <section {...section("activities")}>
          {heading("activities")}
          <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
            <Panel title={t("activities.next")} description={t("activities.nextBody")}>
              {upcoming.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("activities.none")}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {upcoming.map((activity) => {
                    const tasks = data.parts.tasks.filter((task) => task.activity_id === activity.id);
                    const behind = tasks.filter((task) => !task.done_on && task.due_on && task.due_on < today).length;
                    const budget = sumLines(linesOf(activity.id), "out");
                    const days = daysBetween(today, activity.starts_on);
                    return (
                      <Row
                        key={activity.id}
                        dot={isCategory(activity.category) ? <Dot category={activity.category} /> : null}
                        title={activity.title}
                        badge={activity.proposed ? a("proposed") : undefined}
                        note={[period(activity, locale), days <= 0 ? t("activities.ongoing") : t("activities.inDays", { days }), budget ? t("activities.budget", { amount: round(budget) }) : null, tasks.length ? t("activities.tasks", { done: tasks.filter((task) => task.done_on).length, count: tasks.length }) : null].filter(Boolean).join(" · ")}
                        alert={behind ? t("activities.behind", { count: behind }) : undefined}
                        href={`/app/activities/${activity.id}`}
                        open={t("open")}
                      />
                    );
                  })}
                </ul>
              )}
            </Panel>
            <Panel title={t("activities.budgetOf", { year: calendar.year })} description={`${t("activities.count", { count: calendar.count })}${calendar.proposed ? ` · ${t("activities.proposed", { count: calendar.proposed })}` : ""}`}>
              {calendar.count === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("activities.noneYear")}</p>
              ) : (
                <>
                  <dl className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                    {[["planned", calendar.expense], ["expected", calendar.income], ["net", calendar.expense - calendar.income], ...(envelope ? [["envelope", envelope]] : [])].map(([key, value]) => (
                      <div key={key} className={`flex justify-between gap-3 py-2 ${key === "net" ? "font-semibold text-neutral-900" : "text-neutral-700"}`}>
                        <dt>{t(`activities.${key as "net"}`)}</dt>
                        <dd className="tabular-nums">{usd(Number(value))}</dd>
                      </div>
                    ))}
                  </dl>
                  {envelope ? (
                    <>
                      <BudgetBars rows={[{ label: t("activities.share"), width: (calendar.expense / envelope) * 100, value: `${percent(calendar.expense, envelope)} %`, tone: barTone({ key: "prog", planned: envelope, actual: calendar.expense }) }]} />
                      <Notice tone={calendar.expense > envelope ? "error" : "info"}>{calendar.expense > envelope ? t("activities.tooMuch", { amount: usd(calendar.expense - envelope) }) : t("activities.within", { percent: percent(calendar.expense, envelope) ?? 0, amount: usd(envelope - calendar.expense) })}</Notice>
                    </>
                  ) : (
                    <p className="text-body-sm text-neutral-600">{t("activities.noEnvelope", { year: calendar.year })}</p>
                  )}
                </>
              )}
              {soon.length > 0 && (
                <Tasks title={t("activities.soon", { count: soon.length })} more={soon.length - 5 > 0 ? t("activities.more", { count: soon.length - 5 }) : null}>{soon.slice(0, 5).map(taskRow)}</Tasks>
              )}
              {late.length > 0 && (
                <Tasks title={t("activities.late", { count: late.length })} more={late.length - 5 > 0 ? t("activities.more", { count: late.length - 5 }) : null}>{late.slice(0, 5).map(taskRow)}</Tasks>
              )}
            </Panel>
          </div>
        </section>
      )}

      {people !== null && (
        <section {...section("members")}>
          {heading("members")}
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <Kpi label={t("members.active")} value={formatNumber(here.filter((person) => person.state === "active").length, locale)} note={t("members.of", { count: people.length })} />
            <Kpi label={t("members.visitors")} value={formatNumber(here.filter((person) => person.state === "visitor").length, locale)} note={t("members.visitorsNote")} />
            <Kpi label={t("members.joined", { year: thisYear })} value={formatNumber(people.filter((person) => person.joined?.startsWith(thisYear)).length, locale)} note={t("members.baptised", { count: people.filter((person) => person.baptized?.startsWith(thisYear)).length })} />
            <Kpi label={t("members.incomplete")} value={formatNumber(incomplete, locale)} note={incomplete ? t("members.incompleteNote") : t("members.completeNote")} tone={incomplete ? "warn" : "good"} />
            <Kpi label={t("members.birthdays", { month: month(Number(today.slice(5, 7)) - 1, "long") })} value={formatNumber(here.filter((person) => person.born?.slice(5, 7) === today.slice(5, 7)).length, locale)} note={t("members.birthdaysNote")} />
          </dl>
          <p className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm print:hidden">
            <Link href="/app/members?records=incomplete" className="font-semibold text-link underline underline-offset-4">{t("members.openIncomplete")}</Link>
            <Link href="/app/members/celebrations" className="font-semibold text-link underline underline-offset-4">{t("members.openBirthdays")}</Link>
          </p>
        </section>
      )}

      <section {...section("recent")}>
        {heading("recent")}
        <Panel>
          {data.activity.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("recent.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.activity.map((row) => {
                const detail = (row.detail ?? {}) as { reference?: string | null; label?: string | null; amount?: string | null; currency?: string | null };
                const what = isTable(row.table_name) ? t(`recent.tables.${row.table_name}`) : row.table_name;
                return <Row key={row.id} tag={row.area === "social" ? t("social") : t("finance")} title={`${what} · ${f(`audit.actions.${row.action === "INSERT" ? "insert" : row.action === "DELETE" ? "delete" : "update"}`)}`} note={[detail.reference, detail.label, detail.amount && money(Number(detail.amount), detail.currency ?? "USD"), row.actor ?? f("audit.system"), `${formatShortDate(row.at, locale, timeZone)} ${formatTime(row.at, locale, timeZone)}`].filter(Boolean).join(" · ")} />;
              })}
            </ul>
          )}
        </Panel>
      </section>

      <section {...section("notes")}>
        {heading("notes")}
        <Panel description={t("notes.body")}>
          {canWrite && (
            <div className="print:hidden">
              <ActionForm action={addNote} labels={formLabels} submitLabel={t("notes.add")} connected resetOnSuccess>
                <Textarea id="dn_body" name="body" rows={3} label={t("notes.text")} placeholder={t("notes.placeholder")} maxLength={2000} required />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select id="dn_to" name="addressed_to" label={t("notes.to")} defaultValue="general">
                    {(["general", "finance", "social"] as const).map((key) => <option key={key} value={key}>{t(`notes.teams.${key}`)}</option>)}
                  </Select>
                  <Input id="dn_author" name="author" label={t("notes.author")} maxLength={120} autoComplete="off" />
                </div>
              </ActionForm>
            </div>
          )}
          {data.notes.length === 0 ? <p className="text-body-sm text-neutral-600">{t("notes.none")}</p> : (
            <ul className="flex flex-col gap-3">
              {data.notes.map((note) => (
                <li key={note.id} className="flex flex-col gap-2 rounded-lg border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex flex-wrap items-center gap-2 text-caption text-neutral-600">
                      <Badge tone="info">{t(`notes.teams.${note.addressed_to === "finance" || note.addressed_to === "social" ? note.addressed_to : "general"}`)}</Badge>
                      {note.author ?? t("notes.leadership")} · {formatShortDate(note.created_at, locale, timeZone)} {formatTime(note.created_at, locale, timeZone)}
                    </p>
                    {canWrite && <div className="print:hidden"><ActionForm action={removeNote.bind(null, note.id)} labels={formLabels} submitLabel={t("notes.remove")} variant="secondary" connected quiet icon="trash" iconOnly confirm={t("notes.confirm")} /></div>}
                  </div>
                  <p className="text-body-sm whitespace-pre-line text-neutral-900">{note.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </section>
      <p className="text-caption text-neutral-600">{t("footer")} {g("finance.note")}</p>
    </>
  );
}

function Row({ tag, dot, title, badge, note, alert, value, href, open }: { tag?: string; dot?: ReactNode; title: string; badge?: string; note?: string; alert?: string; value?: string; href?: string; open?: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
      {dot}
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-body-sm font-semibold break-words text-neutral-900">
          {tag && <Badge tone="info">{tag}</Badge>}
          {title}
          {badge && <Badge tone="warning">{badge}</Badge>}
        </p>
        {(note || alert) && <p className="text-caption break-words text-neutral-600">{note}{alert && <span className="font-semibold text-danger-ink"> · {alert}</span>}</p>}
      </div>
      {value && <span className="text-body-sm font-semibold text-neutral-900 tabular-nums">{value}</span>}
      {href && <Link href={href} className={buttonClasses("secondary", "min-h-10 px-3 py-1 text-body-sm print:hidden")}>{open}<span className="sr-only"> : {title}</span></Link>}
    </li>
  );
}

function Tasks({ title, more, children }: { title: string; more: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-body font-semibold text-neutral-900">{title}</h4>
      <ul className="flex flex-col divide-y divide-neutral-200">{children}</ul>
      {more && <p className="text-caption text-neutral-600">{more}</p>}
    </div>
  );
}

function Key({ color, line = false, children }: { color: string; line?: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className={line ? "w-5 border-t-2 border-dashed" : "size-2.5 rounded-full"} style={line ? { borderColor: color } : { background: color }} />
      {children}
    </li>
  );
}

function Numbers({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="text-body-sm">
      <summary className="min-h-10 cursor-pointer py-2 font-semibold text-link">{label}</summary>
      {children}
    </details>
  );
}

function Table({ head, rows, foot }: { head: string[]; rows: string[][]; foot: string[] }) {
  const cell = (index: number) => (index === 0 ? "py-2 pr-3 text-left" : "px-2 py-2 text-right whitespace-nowrap");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body-sm tabular-nums">
        <thead><tr className="border-b border-neutral-200 text-caption text-neutral-600">{head.map((text, index) => <th key={index} scope="col" className={`${cell(index)} font-medium`}>{text}</th>)}</tr></thead>
        <tbody>{rows.map((row, line) => <tr key={line} className="border-b border-neutral-200">{row.map((text, index) => <Fragment key={index}>{index === 0 ? <th scope="row" className={`${cell(0)} font-medium text-neutral-900`}>{text}</th> : <td className={cell(index)}>{text}</td>}</Fragment>)}</tr>)}</tbody>
        <tfoot><tr className="font-semibold text-neutral-900">{foot.map((text, index) => <td key={index} className={cell(index)}>{text}</td>)}</tr></tfoot>
      </table>
    </div>
  );
}

import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { cn } from "@/components/ui/cn";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { fdate } from "@/modules/interviews/model";
import { cosignAid, decideIncome, recordIncome } from "./actions";
import { filterRegister, headingShares, missingOn, REGISTER_FILTERS, type HeadingRow, type RegisterFilter } from "./fund";
import { HEADINGS, INCOME_SOURCES } from "./model";
import { PaymentTrail } from "./payment";
import type { loadFund } from "./queries";
import { budgetByHeading } from "./schedule";
import { cash, type ViewProps } from "./views";

type FundData = Awaited<ReturnType<typeof loadFund>>;
type T = (key: string, values?: Record<string, string | number>) => string;

/** Months of the year, and the whole year first. */
function Periods({ year, period, tab, link, locale, t }: { year: number; period: string; tab: string; link: ViewProps["link"]; locale: string; t: T }) {
  const chip = (value: string, label: string) => <Link key={value} href={link(tab, { period: value })} aria-current={value === period ? "true" : undefined} className={buttonClasses(value === period ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>{label}</Link>;
  return (
    <nav aria-label={t("tools.fund.period")} className="flex flex-wrap gap-1.5 print:hidden">
      {chip(String(year), t("tools.fund.wholeYear", { year }))}
      {Array.from({ length: 12 }, (_, index) => chip(`${year}-${String(index + 1).padStart(2, "0")}`, new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, index, 1)))))}
    </nav>
  );
}
export const periodName = (period: string, locale: string) => (period.length === 4 ? period : new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${period}-01T12:00:00Z`)));

/** Where the money went over a period: amount, share, number, average and requests received. */
export function HeadingShares({ data, period, rate, locale, t }: { data: { rows: HeadingRow[]; total: number; count: number }; period: string; rate: number; locale: string; t: T }) {
  const top = data.rows[0];
  const max = Math.max(1, ...data.rows.map((row) => row.usd));
  return (
    <Panel title={t("tools.shares.title", { period: periodName(period, locale) })}>
      {!top ? (
        <p className="text-body text-neutral-600">{t("tools.shares.none")}</p>
      ) : (
        <>
          {top.usd > 0 && <p className="text-body text-neutral-900">{t("tools.shares.top", { heading: t(`headings.${top.heading}`), amount: cash(top.usd, "USD"), share: top.share, count: top.count })}</p>}
          <ul className="flex flex-col gap-4">
            {data.rows.map((row, index) => (
              <li key={row.heading} className="flex flex-col gap-1.5">
                <p className="flex items-baseline justify-between gap-3 text-body-sm"><b className="text-neutral-900">{t(`headings.${row.heading}`)}</b><b className="tabular-nums">{cash(row.usd, "USD")}</b></p>
                <span className="block h-2.5 overflow-hidden rounded-full bg-neutral-100"><span className="block h-full rounded-full" style={{ width: `${(row.usd / max) * 100}%`, background: `var(--chart-${(index % 6) + 1}, var(--color-brand))` }} /></span>
                <span className="text-caption text-neutral-600">{[t("tools.shares.part", { share: row.share }), t("tools.shares.count", { count: row.count }), row.count ? t("tools.shares.average", { amount: cash(row.average, "USD") }) : null, row.requests ? t("tools.shares.requests", { count: row.requests }) : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          <p className="text-caption text-neutral-600">{t("tools.shares.total", { amount: cash(data.total, "USD"), count: data.count, rate: rate.toLocaleString(locale) })}</p>
        </>
      )}
    </Panel>
  );
}

export function FundView({ data, view, period, filter, rate, locale, userId, t }: { data: FundData; view: ViewProps; period: string; filter: RegisterFilter; rate: number; locale: string; userId: string | null; t: T }) {
  const { board, can, extra, people, year, today, formLabels, link } = view;
  const { fund } = data;
  const nameOf = new Map(people.map((row) => [row.id, row.full_name]));
  const budget = budgetByHeading(extra.recurring, (board.budget?.envelopes ?? {}) as Record<string, number>, rate);
  const pendingIncome = data.income.filter((row) => row.status === "pending");
  const shares = headingShares(data.aids, data.cases, new Map(data.aids.flatMap((aid) => (aid.case_id ? [[aid.case_id, aid.heading] as const] : []))), period, rate);
  const spentOn = (heading: string) => headingShares(data.aids, [], new Map(), String(year), rate).rows.find((row) => row.heading === heading)?.usd ?? 0;
  const lines = [
    ...data.income.filter((row) => row.status !== "rejected").map((row) => ({ id: row.id, on: row.received_on, direction: "in" as const, currency: row.currency, amount: Number(row.amount), pending: row.status === "pending", incomplete: false, income: row, aid: null, label: "" })),
    ...data.aids.filter((aid) => aid.kind === "cash").map((aid) => ({ id: aid.id, on: aid.paid_on ?? "", direction: "out" as const, currency: aid.currency ?? "USD", amount: Number(aid.amount), pending: aid.status === "paid", incomplete: missingOn(aid).length > 0, income: null, aid, label: "" })),
    ...(fund?.journal ?? []).map((row) => ({ id: row.id, on: row.on, direction: row.direction, currency: row.currency, amount: Number(row.amount), pending: false, incomplete: false, income: null, aid: null, label: row.label ?? t("tools.fund.journal") })),
  ];
  const shown = filterRegister(lines, filter, period);
  const inside = filterRegister(lines, "all", period).filter((line) => !(line.direction === "in" && line.pending));
  const sum = (direction: "in" | "out", currency: string) => inside.filter((line) => line.direction === direction && line.currency === currency).reduce((total, line) => total + line.amount, 0);
  const payments = inside.filter((line) => line.aid);
  const traced = payments.filter((line) => !line.incomplete).length;
  const total = HEADINGS.reduce((all, key) => ({ budget: all.budget + budget[key].scheduled + budget[key].onNeed, received: all.received + (fund?.received[key] ?? 0), spent: all.spent + spentOn(key) }), { budget: 0, received: 0, spent: 0 });
  const head = "py-2 pr-3 font-medium";
  const cell = "py-2 pr-3 tabular-nums";
  return (
    <>
      {!board.settings.fund_account_id && <Notice tone="info">{t("tools.fund.noAccount")}</Notice>}
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">
        <Kpi label={t("kpi.fundUsd")} value={board.balance_usd === null ? "—" : cash(Number(board.balance_usd), "USD")} note={board.fund_account ?? undefined} icon="wallet" />
        <Kpi label={t("kpi.fundCdf")} value={board.balance_cdf === null ? "—" : cash(Number(board.balance_cdf), "CDF")} />
        <Kpi label={t("tools.fund.allocation", { year })} value={cash(Number(fund?.allocation_usd ?? 0), "USD")} />
        <Kpi label={t("tools.fund.toValidate")} value={String(pendingIncome.length)} tone={pendingIncome.length ? "warn" : "neutral"} />
      </dl>

      {can.money && (
        <details className="rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
          <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("tools.income.new")}</summary>
          <p className="text-body-sm text-neutral-700">{t("tools.income.body")}</p>
          <ActionForm action={recordIncome} labels={formLabels} submitLabel={t("tools.income.submit")} connected resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Input id="in_date" name="received_on" type="date" label={t("fields.date")} defaultValue={today} max={today} required />
              <Input id="in_amount" name="amount" inputMode="decimal" label={t("fields.amount")} required />
              <Select id="in_cur" name="currency" label={t("fields.currency")} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
              <Select id="in_source" name="source" label={t("tools.income.source")} defaultValue="offering">{INCOME_SOURCES.map((source) => <option key={source} value={source}>{t(`tools.income.sources.${source}`)}</option>)}</Select>
              <Select id="in_head" name="heading" label={t("tools.income.use")} defaultValue="">
                <option value="">{t("tools.income.shared")}</option>
                {HEADINGS.map((heading) => <option key={heading} value={heading}>{t("tools.income.only", { heading: t(`headings.${heading}`) })}</option>)}
              </Select>
              <Input id="in_note" name="note" label={t("tools.income.note")} maxLength={300} />
            </div>
          </ActionForm>
        </details>
      )}

      {pendingIncome.length > 0 && (
        <Panel title={t("tools.income.waiting", { count: pendingIncome.length })} description={t("tools.income.waitingBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {pendingIncome.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 py-3">
                <p className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0"><b className="block text-body text-neutral-900 tabular-nums">{cash(Number(row.amount), row.currency)}</b><span className="text-body-sm text-neutral-700">{[t(`tools.income.sources.${row.source}`), row.heading ? t(`headings.${row.heading}`) : t("tools.income.shared"), row.donor, row.note].filter(Boolean).join(" · ")}</span></span>
                  <span className="text-caption text-neutral-600">{row.number} · {fdate(row.received_on)} · {row.recorded_by_name ?? "—"}</span>
                </p>
                {can.lead && row.recorded_by === userId && <p className="text-caption text-neutral-600">{t("tools.income.other")}</p>}
                {can.lead && row.recorded_by !== userId && (
                  <ActionForm action={decideIncome.bind(null, row.id)} labels={formLabels} submitLabel={t("aids.decide")} variant="secondary" connected>
                    {row.source === "allocation" && <p className="text-body-sm text-neutral-700">{t("tools.income.allocationHint")}</p>}
                    <div className="grid gap-3 md:grid-cols-3">
                      <Select id={`di_${row.id}`} name="decision" label={t("aids.decision")} defaultValue="validate"><option value="validate">{t("tools.income.validate")}</option><option value="refuse">{t("aids.refuse")}</option></Select>
                      <Input id={`dn_${row.id}`} name="note" label={t("tools.income.reason")} maxLength={300} className="md:col-span-2" />
                    </div>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={t("tools.fund.headings", { year })} description={t("tools.fund.headingsBody")}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-body-sm">
            <thead><tr className="border-b border-neutral-300 text-neutral-600"><th className={head}>{t("fields.heading")}</th>{["share", "roomUsd", "roomCdf", "budget", "received", "spent", "left"].map((key) => <th key={key} className={`${head} text-right`}>{t(`tools.fund.columns.${key}`)}</th>)}</tr></thead>
            <tbody>
              {HEADINGS.map((key) => {
                const room = fund?.available[key] ?? { USD: 0, CDF: 0 };
                const planned = budget[key].scheduled + budget[key].onNeed;
                const low = key === "reserve" && Number(room.USD) + Number(room.CDF) / rate < board.settings.reserve_floor_usd;
                return (
                  <tr key={key} className="border-b border-neutral-200">
                    <th scope="row" className={`${cell} font-medium text-neutral-900`}>{t(`headings.${key}`)}</th>
                    <td className={`${cell} text-right`}>{Number(board.settings.fund_split?.[key] ?? 0)}&nbsp;%</td>
                    <td className={cn(cell, "text-right font-semibold", (Number(room.USD) < 0 || low) && "text-danger-ink")}>{cash(Number(room.USD), "USD")}</td>
                    <td className={cn(cell, "text-right font-semibold", Number(room.CDF) < 0 && "text-danger-ink")}>{cash(Number(room.CDF), "CDF")}</td>
                    <td className={`${cell} text-right`}>{cash(planned, "USD")}</td>
                    <td className={`${cell} text-right`}>{cash(Number(fund?.received[key] ?? 0), "USD")}</td>
                    <td className={`${cell} text-right`}>{cash(spentOn(key), "USD")}</td>
                    <td className={cn(cell, "text-right font-semibold", planned - spentOn(key) < -0.005 && "text-danger-ink")}>{cash(planned - spentOn(key), "USD")}</td>
                  </tr>
                );
              })}
              <tr className="font-bold"><th scope="row" className={cell}>{t("tools.total")}</th><td /><td /><td /><td className={`${cell} text-right`}>{cash(total.budget, "USD")}</td><td className={`${cell} text-right`}>{cash(total.received, "USD")}</td><td className={`${cell} text-right`}>{cash(total.spent, "USD")}</td><td className={`${cell} text-right`}>{cash(total.budget - total.spent, "USD")}</td></tr>
            </tbody>
          </table>
        </div>
        {total.received < 0.005 && <Notice tone="info">{t("tools.fund.nothingReceived", { year })}</Notice>}
      </Panel>

      <Periods year={year} period={period} tab="fund" link={link} locale={locale} t={t} />
      <HeadingShares data={shares} period={period} rate={rate} locale={locale} t={t} />

      <Panel title={t("tools.register.title", { period: periodName(period, locale) })}>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">
          <Kpi label={t("tools.register.inUsd")} value={cash(sum("in", "USD"), "USD")} />
          <Kpi label={t("tools.register.outUsd")} value={cash(sum("out", "USD"), "USD")} />
          <Kpi label={t("tools.register.inCdf")} value={cash(sum("in", "CDF"), "CDF")} />
          <Kpi label={t("tools.register.outCdf")} value={cash(sum("out", "CDF"), "CDF")} />
        </dl>
        {payments.length > 0 && <p className={cn("rounded-xl p-3 text-body-sm", traced < payments.length ? "bg-warning-soft text-warning-ink" : "bg-success-soft text-success-ink")}>{t("tools.register.traced", { done: traced, count: payments.length })}{traced < payments.length ? ` ${t("tools.register.useFilter")}` : ""}</p>}
        <nav aria-label={t("cases.filter")} className="flex flex-wrap gap-2">
          {REGISTER_FILTERS.map((value) => <Link key={value} href={link("fund", { period, show: value })} aria-current={value === filter ? "page" : undefined} className={buttonClasses(value === filter ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>{t(`tools.register.filters.${value}`)}</Link>)}
        </nav>
        {shown.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("tools.register.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {shown.slice(0, 300).map((line) => (
              <li key={line.id} className="flex flex-col gap-2 py-3">
                <p className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0">
                    <b className="block text-body-sm text-neutral-900">{line.income ? t(`tools.income.sources.${line.income.source}`) : line.aid ? line.aid.description : line.label}</b>
                    <span className="text-caption text-neutral-600">
                      {[fdate(line.on), line.income?.number ?? line.aid?.number, line.income ? (line.income.heading ? t(`headings.${line.income.heading}`) : t("tools.income.shared")) : line.aid ? t(`headings.${line.aid.heading}`) : null, line.income?.donor, line.aid?.beneficiary_id ? nameOf.get(line.aid.beneficiary_id) : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex items-center gap-2"><b className={cn("tabular-nums", line.direction === "in" ? "text-success-ink" : "text-neutral-900")}>{line.direction === "in" ? "+" : "−"}{cash(line.amount, line.currency)}</b>{line.pending && <Badge tone="warning">{t(line.income ? "tools.income.pending" : "aidStatus.paid")}</Badge>}</span>
                </p>
                {line.aid && <PaymentTrail aid={line.aid} files={data.files} changes={data.changes} people={people} canEdit={can.money} formLabels={formLabels} t={t} />}
                {line.aid?.status === "paid" && can.lead && <ActionForm action={cosignAid.bind(null, line.aid.id)} labels={formLabels} submitLabel={t("aids.cosign")} variant="secondary" confirm={t("aids.cosignConfirm")} connected quiet />}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

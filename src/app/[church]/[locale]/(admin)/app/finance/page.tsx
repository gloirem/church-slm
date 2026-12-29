import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { localizePath } from "@/lib/routing";
import { buttonClasses } from "@/components/ui/button";
import { AreaLines, Donut, HBars, Kpi } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatMoney, formatMonthYear, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { recordEntry } from "@/modules/finance/actions";
import { isReportPeriod, itemAmount, planFor, plusDays, treasury, budgetUse, wholePeriod } from "@/modules/finance/book";
import { CountMoney } from "@/modules/finance/count-money";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, isRubric, occurrences, RUBRICS, STEP_PERMISSIONS, supplierState, topSlices } from "@/modules/finance/model";
import { PeriodPicker } from "@/modules/finance/parts";
import { loadBook, loadFinanceDashboard, loadJournalSpan, loadOpenRequests, loadPlanSource, loadSocialTotals, loadSupplierSchedule } from "@/modules/finance/queries";
import { FinanceNav } from "@/modules/finance/nav";
import { PaymentFields } from "@/modules/finance/payment-fields";
import { TeamNotes } from "@/modules/governance/team-notes";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;
const DATE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("title") };
}

/** Finance at a glance: one database call, charts drawn on the server. Only validated entries count. */
export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view") && access.can("logistics.manage")) redirect(localizePath(locale, "/app/finance/suppliers"));
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const typed = typeof query.from === "string" && DATE.test(query.from) && typeof query.to === "string" && DATE.test(query.to) ? { from: query.from, to: query.to } : null;
  const period = isReportPeriod(query.p) ? query.p : "year";
  const whole = period === "custom" ? (typed ? (typed.from <= typed.to ? typed : { from: typed.to, to: typed.from }) : wholePeriod("month", today, null)) : wholePeriod(period, today, period === "all" ? (await loadJournalSpan(access)).first : null);
  const range = { from: whole.from > today ? today : whole.from, to: whole.to < today ? whole.to : today };
  const thisYear = Number(today.slice(0, 4));
  const soon = plusDays(today, 14);
  const [data, suppliers, book, yearBook, { source }, requests, social] = await Promise.all([
    loadFinanceDashboard(access, range.from, range.to),
    loadSupplierSchedule(access),
    loadBook(access, range.from, range.to),
    loadBook(access, `${thisYear}-01-01`, `${thisYear}-12-31`),
    loadPlanSource(access, [thisYear], today),
    loadOpenRequests(access),
    loadSocialTotals(access, thisYear),
  ]);
  const owed = suppliers.filter((payment) => supplierState(payment, today) === "toValidate");
  const owedIn = (currency: "USD" | "CDF") => owed.filter((payment) => payment.currency === currency).reduce((sum, payment) => sum + payment.amount, 0);
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const short = (value: number) => formatNumber(Math.round(value), locale);
  const round = (value: number) => `${short(value)} USD`;
  const header = (
    <PageHeader
      title={t("title")}
      description={t("description")}
      actions={access.can("finance.enter") && data && data.accounts.length > 0 ? <a href="#nouvelle-ecriture" className={buttonClasses("primary")}>{t("newEntry")}</a> : undefined}
    />
  );
  const nav = <FinanceNav current="overview" access={access} />;
  if (!data || data.accounts.length === 0) {
    return (
      <>
        {header}
        {nav}
        <EmptyState title={t("empty.title")} description={access.can("finance.manage") ? t("empty.manage") : t("empty.body")} />
      </>
    );
  }
  const result = data.income_usd - data.expense_usd;
  const canSign = requests.filter((request) => request.status === "in_progress" && access.can(STEP_PERMISSIONS[request.circuit[request.step] ?? 0] ?? "finance.authorize") && !request.signedBy.includes(access.userId)).length;
  const toPay = access.can("finance.enter") ? requests.filter((request) => request.status === "authorized").length : 0;
  const todo = [
    { key: "toValidate", count: access.can("finance.validate") ? data.pending : 0, href: "/app/finance/entries?status=pending" },
    { key: "toSign", count: canSign, href: "/app/finance/requests?f=mine" },
    { key: "toPay", count: toPay, href: "/app/finance/requests?f=authorized" },
  ].filter((row) => row.count > 0);
  const strained = budgetUse(source, yearBook, thisYear).filter((use) => use.planned > 0 && use.used / use.planned >= 0.9);
  const yearPlan = planFor(source, `${thisYear}-01-01`, `${thisYear}-12-31`);
  const yearIn = yearBook.cells.filter((cell) => cell.direction === "in").reduce((sum, cell) => sum + Number(cell.usd), 0);
  const yearOut = yearBook.cells.filter((cell) => cell.direction === "out").reduce((sum, cell) => sum + Number(cell.usd), 0) + yearBook.committed.reduce((sum, row) => sum + Number(row.usd), 0);
  const due = source.items
    .filter((item) => item.active)
    .flatMap((item) => occurrences(item, today, soon).map((date) => ({ date, label: item.label, amount: itemAmount(item, date.slice(0, 4)), currency: item.currency, opened: requests.some((request) => request.recurring_item_id === item.id && request.due_on === date) })))
    .concat(suppliers.filter((payment) => payment.due_on >= today && payment.due_on <= soon && ["upcoming", "toValidate"].includes(supplierState(payment, today))).map((payment) => ({ date: payment.due_on, label: `${payment.label} · ${payment.purchase}`, amount: payment.amount, currency: payment.currency, opened: false })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  const low = Math.min(0, ...book.line.map((point) => Number(point.usd)));
  const rubric = (key: string) => (isRubric(key) ? t(`rubrics.${key}`) : key);

  return (
    <>
      {header}
      {nav}
      <PeriodPicker path="/app/finance" period={period} from={whole.from} to={whole.to} today={today} />
      <TeamNotes access={access} team="finance" locale={locale} timeZone={church.timeZone} />

      {(todo.length > 0 || strained.length > 0) && (
        <Panel title={t("overview.todo")}>
          {strained.map((use) => (
            <Notice key={use.kind} tone="pending">
              {t("overview.strained", { kind: t(`detail.kinds.${use.kind}`), percent: Math.round((use.used * 100) / use.planned), used: usd(use.used), planned: usd(use.planned) })}
            </Notice>
          ))}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {todo.map((row) => (
              <li key={row.key}>
                <Link href={row.href} className="flex items-center gap-3 rounded-lg border border-neutral-200 p-3 hover:border-brand">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-warning-soft text-h3 font-semibold text-warning-ink tabular-nums">{row.count}</span>
                  <span className="text-body-sm font-medium text-neutral-900">{t(`overview.${row.key}`, { count: row.count })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {owed.length > 0 && (
        <Notice tone="pending">
          {t("suppliersPage.alert", { count: owed.length, amount: (["USD", "CDF"] as const).filter((currency) => owedIn(currency) > 0).map((currency) => formatMoney(owedIn(currency), currency, locale)).join(" + ") })}{" "}
          <Link href="/app/finance/suppliers" className="font-semibold underline">{t("suppliersPage.see")}</Link>
        </Notice>
      )}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label={t("kpi.income")} value={round(data.income_usd)} trend={data.months.map((month) => Number(month.income))} />
        <Kpi label={t("kpi.expense")} value={round(data.expense_usd)} trend={data.months.map((month) => Number(month.expense))} trendColor={1} />
        <Kpi label={t("kpi.result")} value={round(result)} note={result >= 0 ? t("kpi.surplus") : t("kpi.deficit")} tone={result >= 0 ? "good" : "bad"} />
        <Kpi label={t("kpi.cash")} value={round(data.cash_usd)} note={t("kpi.cashNote")} />
        <Kpi label={t("kpi.pending")} value={formatNumber(data.pending, locale)} note={data.pending > 0 ? t("kpi.toValidate") : t("kpi.upToDate")} tone={data.pending > 0 ? "warn" : "good"} />
        <Kpi label={t("kpi.unjustified")} value={round(data.unjustified_usd)} note={data.unjustified_usd > 0 ? t("kpi.toDocument") : t("kpi.none")} tone={data.unjustified_usd > 0 ? "warn" : "good"} />
      </dl>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr] [&>*]:min-w-0">
        <Panel title={t("charts.months")} description={t("charts.monthsBody")}>
          <AreaLines
            label={t("charts.months")}
            endLabels={false}
            format={short}
            labels={data.months.map((month) => formatMonthYear(month.month, locale).slice(0, 3))}
            series={[
              { name: t("income"), values: data.months.map((month) => Number(month.income)) },
              { name: t("expense"), values: data.months.map((month) => Number(month.expense)), dashed: true },
            ]}
          />
        </Panel>
        <Panel title={t("accounts.title")} description={t("accounts.body")}>
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm tabular-nums">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("accounts.name")}</th>
                  <th className="px-3 py-2 text-right font-medium">USD</th>
                  <th className="py-2 pl-3 text-right font-medium">CDF</th>
                </tr>
              </thead>
              <tbody>
                {data.accounts.map((account) => (
                  <tr key={account.id} className="border-b border-neutral-200 last:border-0">
                    <td className="py-2.5 pr-3">
                      <Link href={`/app/finance/entries?account=${account.id}`} className="font-medium text-link underline underline-offset-4">
                        {account.name}
                      </Link>
                      <span className="block text-caption text-neutral-600">{t(`accounts.kinds.${account.kind === "bank" || account.kind === "project" || account.kind === "mobile_money" ? account.kind : "cash"}`)}</span>
                    </td>
                    <td className={`px-3 py-2.5 text-right font-medium ${Number(account.usd) < 0 ? "text-danger-ink" : ""}`}>{formatNumber(Number(account.usd), locale, 2)}</td>
                    <td className={`py-2.5 pl-3 text-right font-medium ${Number(account.cdf) < 0 ? "text-danger-ink" : ""}`}>{formatNumber(Number(account.cdf), locale, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("overview.balance")} description={t("overview.balanceBody")}>
          {low < 0 ? <Notice tone="pending">{t("overview.balanceNegative")}</Notice> : null}
          <AreaLines label={t("overview.balance")} format={short} labels={book.line.map((point) => formatShortDate(point.on, locale, "UTC").slice(0, 5))} series={[{ name: t("kpi.cash"), values: book.line.map((point) => Math.max(0, Number(point.usd))) }]} />
        </Panel>
        <Panel title={t("overview.boxes")} description={t("overview.boxesBody")}>
          <HBars format={(value) => usd(value)} rows={data.accounts.map((account) => ({ label: account.name, value: treasury(book, source.rate, account.id).after }))} />
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("overview.due")}>
          {due.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("overview.dueNone")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {due.map((row, index) => (
                <li key={index} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="block text-body-sm font-medium text-neutral-900">{row.label}</span>
                    <span className="block text-caption text-neutral-600">
                      {formatDayAndMonth(row.date, locale)}
                      {row.opened && ` · ${t("overview.opened")}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-body-sm font-semibold tabular-nums">{formatMoney(row.amount, row.currency === "CDF" ? "CDF" : "USD", locale)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/app/finance/recurring" className="text-body-sm font-semibold text-link underline underline-offset-4">
            {t("overview.openCalendar")}
          </Link>
        </Panel>
        <Panel title={t("overview.categories")} description={t("overview.categoriesBody")}>
          {book.cells.some((cell) => cell.direction === "in") ? (
            <HBars format={(value) => usd(value)} rows={data.income_by_category.map((row) => ({ label: row.label, value: Number(row.usd), hint: data.income_usd > 0 ? `${Math.round((Number(row.usd) * 100) / data.income_usd)} %` : undefined }))} />
          ) : (
            <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr] [&>*]:min-w-0">
        <Panel title={t("recent.title")}>
          {data.recent.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.recent.map((entry) => (
                <li key={entry.id} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="block truncate text-body-sm font-medium text-neutral-900">{entry.category}</span>
                    <span className="block truncate text-caption text-neutral-600">
                      {formatDayAndMonth(entry.entry_date, locale)}
                      {entry.note && ` · ${entry.note}`}
                    </span>
                  </span>
                  <span className={`shrink-0 text-body-sm font-semibold tabular-nums ${entry.direction === "in" ? "text-success-ink" : "text-danger-ink"}`}>
                    {entry.direction === "in" ? "+" : "−"}
                    {formatMoney(Number(entry.amount), entry.currency, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/app/finance/entries" className="text-body-sm font-semibold text-link underline underline-offset-4">
            {t("recent.all")}
          </Link>
        </Panel>
        <Panel title={t("charts.income")} description={t("charts.periodBody")}>
          {data.income_by_category.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
          ) : (
            <Donut label={t("charts.income")} format={short} slices={topSlices(data.income_by_category.map((row) => ({ label: row.label, value: Number(row.usd) })), 5, t("other"))} />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("charts.expenses")} description={t("charts.periodBody")}>
          {data.expense_by_rubric.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("noEntries")}</p>
          ) : (
            <HBars format={(value) => usd(value)} rows={data.expense_by_rubric.map((row) => ({ label: rubric(row.label), value: Number(row.usd), hint: data.expense_usd > 0 ? `${Math.round((Number(row.usd) * 100) / data.expense_usd)} %` : undefined }))} />
          )}
        </Panel>
        <div className="flex flex-col gap-6 [&>*]:min-w-0">
        <Panel title={t("projects.title")} description={t("projects.body")}>
          {data.projects.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("projects.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.projects.map((project) => {
                const share = Number(project.target) > 0 ? Math.min(100, Math.round((Number(project.collected_usd) * 100) / Number(project.target))) : 0;
                return (
                  <li key={project.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-body font-semibold text-neutral-900">{project.name}</p>
                      <Badge tone={project.status === "open" ? "success" : "neutral"}>{t(`projects.status.${project.status === "open" ? "open" : "closed"}`)}</Badge>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={t("projects.collectedShare", { share })}>
                      <div className="h-full rounded-full" style={{ width: `${share}%`, background: "var(--chart-2)" }} />
                    </div>
                    <p className="text-body-sm text-neutral-600 tabular-nums">
                      {t("projects.line", { collected: usd(Number(project.collected_usd)), target: formatMoney(Number(project.target), project.currency, locale), pledged: formatMoney(Number(project.pledged), project.currency, locale), progress: project.progress })}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        {social && (
          <Panel title={t("social.title", { year: thisYear })} description={t("social.body")}>
            <HBars
              format={(value) => usd(value)}
              rows={[
                { label: t("social.spent", { count: social.payments }), value: Number(social.spent_usd), of: social.budget_usd === null ? undefined : Number(social.budget_usd), hint: social.budget_usd === null ? undefined : t("overview.of", { amount: usd(Number(social.budget_usd)) }) },
                ...Object.entries(social.by_heading).sort((a, b) => Number(b[1]) - Number(a[1])).map(([key, value]) => ({ label: t(`social.headings.${key}`), value: Number(value) })),
              ]}
            />
            <p className="text-body-sm text-neutral-700">{social.fund_account ? t("social.fund", { name: social.fund_account, usd: usd(Number(social.balance_usd ?? 0)), cdf: formatMoney(Number(social.balance_cdf ?? 0), "CDF", locale) }) : t("social.noFund")}</p>
          </Panel>
        )}
        <Panel title={t("budget.title", { year: thisYear })}>
          {yearPlan.totalIn + yearPlan.totalOut <= 0 ? (
            <p className="text-body-sm text-neutral-600">{t("budget.none", { year: thisYear })}</p>
          ) : (
            <HBars
              format={(value) => usd(value)}
              rows={[
                { label: t("overview.budgetIn"), value: yearIn, of: yearPlan.totalIn, hint: t("overview.of", { amount: usd(yearPlan.totalIn) }) },
                { label: t("overview.budgetOut"), value: yearOut, of: yearPlan.totalOut, hint: t("overview.of", { amount: usd(yearPlan.totalOut) }) },
              ]}
            />
          )}
          <Link href="/app/finance/budget" className="text-body-sm font-semibold text-link underline underline-offset-4">
            {t("overview.openBudget")}
          </Link>
        </Panel>
        </div>
      </div>

      <div className="grid gap-6 [&>*]:min-w-0">
        {access.can("finance.enter") && (
          <div id="nouvelle-ecriture" className="scroll-mt-24">
          <Panel title={t("record.title")} description={t("record.body")}>
            <ActionForm action={recordEntry} labels={formLabels} submitLabel={t("record.submit")} connected resetOnSuccess>
              <Select id="direction" name="direction" label={t("record.direction")} defaultValue="in">
                <option value="in">{t("income")}</option>
                <option value="out">{t("expense")}</option>
              </Select>
              <Select id="category" name="category" label={t("record.category")} helper={t("record.categoryHelper")} defaultValue={INCOME_CATEGORIES[0]}>
                <optgroup label={t("income")}>
                  {INCOME_CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </optgroup>
                <optgroup label={t("expense")}>
                  {EXPENSE_CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </optgroup>
              </Select>
              <Select id="rubric" name="rubric" label={t("record.rubric")} helper={t("record.rubricHelper")} defaultValue="">
                <option value="">{t("record.noRubric")}</option>
                {RUBRICS.map((key) => (
                  <option key={key} value={key}>
                    {t(`rubrics.${key}`)}
                  </option>
                ))}
              </Select>
              <Select id="account_id" name="account_id" label={t("record.account")} defaultValue={data.accounts[0]?.id}>
                {data.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
              <Input id="entry_date" name="entry_date" type="date" label={t("record.date")} defaultValue={today} max={today} required />
              <CountMoney id="entry" amountName="amount" locale={locale} labels={{ account: t("record.account"), currency: t("record.currency"), amount: t("record.amount"), open: t("notes.open"), help: t("notes.help"), note: t.raw("notes.note") as string }} />
              <Input id="witness" name="witness" label={t("incomeSheet.witness")} helper={t("incomeSheet.optional")} maxLength={120} autoComplete="off" />
              <PaymentFields id="entry" />
              <Textarea id="note" name="note" rows={2} label={t("record.note")} helper={t("record.noteHelper")} maxLength={600} />
            </ActionForm>
          </Panel>
          </div>
        )}
      </div>
    </>
  );
}

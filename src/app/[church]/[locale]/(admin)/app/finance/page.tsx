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
import { formatDayAndMonth, formatMoney, formatMonthYear, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { recordEntry } from "@/modules/finance/actions";
import { CURRENCIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, isPeriod, isRubric, PERIODS, periodRange, RUBRICS, supplierState, topSlices } from "@/modules/finance/model";
import { loadFinanceDashboard, loadSupplierSchedule } from "@/modules/finance/queries";
import { FinanceNav } from "@/modules/finance/nav";
import { PaymentFields } from "@/modules/finance/payment-fields";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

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
  const period = isPeriod(query.p) ? query.p : "year";
  const range = periodRange(period, today);
  const [data, suppliers] = await Promise.all([loadFinanceDashboard(access, range.from, range.to), loadSupplierSchedule(access)]);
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
  const rubric = (key: string) => (isRubric(key) ? t(`rubrics.${key}`) : key);
  const year = Number(range.to.slice(0, 4));
  const budgetIn = data.budget.filter((line) => line.direction === "in").reduce((sum, line) => sum + Number(line.amount), 0);
  const budgetOut = data.budget.filter((line) => line.direction === "out").reduce((sum, line) => sum + Number(line.amount), 0);

  return (
    <>
      {header}
      {nav}
      <nav aria-label={t("period.label")} className="flex flex-wrap gap-2">
        {PERIODS.map((key) => (
          <Link key={key} href={`/app/finance?p=${key}`} aria-current={key === period ? "page" : undefined} className={buttonClasses(key === period ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {t(`period.${key}`)}
          </Link>
        ))}
      </nav>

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
        <Panel title={t("budget.title", { year })} description={data.budget.length > 0 ? t("budget.body") : undefined}>
          {data.budget.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("budget.none", { year })}</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3">
                <Kpi label={t("budget.income")} value={round(budgetIn)} />
                <Kpi label={t("budget.expense")} value={round(budgetOut)} />
              </dl>
              <HBars format={(value) => usd(value)} rows={data.budget.map((line) => ({ label: `${line.direction === "in" ? t("income") : t("expense")} · ${line.direction === "out" ? rubric(line.key) : line.key}`, value: Number(line.amount) }))} />
            </>
          )}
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
              <Input id="amount" name="amount" inputMode="decimal" label={t("record.amount")} required autoComplete="off" />
              <Select id="currency" name="currency" label={t("record.currency")} defaultValue="USD">
                {CURRENCIES.map((currency) => (
                  <option key={currency}>{currency}</option>
                ))}
              </Select>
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

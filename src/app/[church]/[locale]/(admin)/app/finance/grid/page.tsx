import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatMoney, formatMonthYear, formatWeekday } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { monthEnd, plusDays } from "@/modules/finance/book";
import { GridTable } from "@/modules/finance/grid-table";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, RUBRICS } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadGrid } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("grid.title") };
}

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

/** The month's entry grid: a day by row, a category by column, for one cash box and one currency. */
export default async function FinanceGridPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const today = todayIn(church.timeZone);
  const accounts = await loadAccounts(access);
  const month = typeof query.month === "string" && MONTH.test(query.month) ? query.month : today.slice(0, 7);
  const currency = query.currency === "CDF" ? "CDF" : "USD";
  const account = accounts.find((row) => row.id === query.account) ?? accounts[0];
  const header = <PageHeader title={t("grid.title")} description={t("grid.body")} />;
  if (!account) {
    return (
      <>
        {header}
        <FinanceNav current="grid" access={access} />
        <Panel>
          <p className="text-body-sm text-neutral-600">{t("empty.body")}</p>
        </Panel>
      </>
    );
  }
  const grid = await loadGrid(access, account.id, month, currency);
  if (!grid?.allowed) return <NoAccess />;
  const canEnter = access.can("finance.enter");
  const editable = canEnter && !grid.closed;
  const link = (change: { month?: string; currency?: string }) => `/app/finance/grid?account=${account.id}&month=${change.month ?? month}&currency=${change.currency ?? currency}`;
  const money = (value: number) => formatMoney(value, currency, locale);
  const sum = (direction: "in" | "out", field: "amount" | "waiting") => grid.cells.filter((cell) => cell.direction === direction).reduce((total, cell) => total + Number(cell[field]), 0);
  const days = Array.from({ length: Number(monthEnd(month).slice(8)) }, (_, index) => {
    const day = plusDays(`${month}-01`, index);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    return { day, number: index + 1, weekday: formatWeekday(weekday, locale).slice(0, 3), long: formatDayAndMonth(day, locale), sunday: weekday === 0, today: day === today, future: day > today };
  });
  return (
    <>
      {header}
      <FinanceNav current="grid" access={access} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <Input id="month" name="month" type="month" label={t("entries.month")} defaultValue={month} required />
          <Select id="account" name="account" label={t("record.account")} defaultValue={account.id}>
            {accounts.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
          <input type="hidden" name="currency" value={currency} />
          <button type="submit" className={buttonClasses("primary")}>
            {t("entries.apply")}
          </button>
        </form>
        <nav aria-label={t("record.currency")} className="flex gap-2">
          {(["USD", "CDF"] as const).map((key) => (
            <Link key={key} href={link({ currency: key })} aria-current={key === currency ? "page" : undefined} className={buttonClasses(key === currency ? "primary" : "secondary")}>
              {t(key === "USD" ? "incomeSheet.dollars" : "incomeSheet.francs")}
            </Link>
          ))}
        </nav>
      </div>
      <nav aria-label={t("entries.month")} className="flex items-center justify-between gap-3">
        <Link href={link({ month: plusDays(`${month}-01`, -1).slice(0, 7) })} className={buttonClasses("secondary", "min-h-9 px-3 py-1")}>
          {t("grid.before")}
        </Link>
        <h2 className="text-h3 font-semibold text-neutral-900 capitalize">{formatMonthYear(month, locale)}</h2>
        <Link href={link({ month: plusDays(monthEnd(month), 1).slice(0, 7) })} className={buttonClasses("secondary", "min-h-9 px-3 py-1")}>
          {t("grid.after")}
        </Link>
      </nav>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi label={t("grid.opening")} value={money(Number(grid.opening))} />
        <Kpi label={t("grid.received")} value={money(sum("in", "amount"))} note={t("grid.toValidate", { amount: money(sum("in", "waiting")) })} />
        <Kpi label={t("grid.spent")} value={money(sum("out", "amount"))} note={t("grid.toSign", { amount: money(sum("out", "waiting")) })} />
      </dl>
      {grid.closed && <Notice tone="info">{t("grid.closed")}</Notice>}
      <p className="text-body-sm text-neutral-700">{editable ? t("grid.howTo") : canEnter ? t("grid.closedHow") : t("grid.readOnly")}</p>
      <GridTable
        key={`${account.id}${month}${currency}`}
        days={days}
        incomes={[...INCOME_CATEGORIES]}
        expenses={EXPENSE_CATEGORIES.map((key) => ({ key, label: t(`detail.kinds.${key === "Coût fixe" ? "fixe" : key === "Dépense courante" ? "courante" : "ponctuelle"}`) }))}
        cells={grid.cells}
        other={grid.other}
        opening={Number(grid.opening)}
        currency={currency}
        accountId={account.id}
        editable={editable}
        rubrics={RUBRICS.map((key) => ({ key, label: t(`rubrics.${key}`) }))}
        formLabels={formLabels}
        locale={locale}
        labels={{
          day: t("grid.day"),
          totalIn: t("grid.totalIn"),
          totalOut: t("grid.totalOut"),
          balance: t("grid.balance"),
          other: t("grid.other"),
          total: t("budgetPage.total"),
          failed: formLabels.failed,
          saving: formLabels.saving,
          cell: t.raw("grid.cell") as string,
          expenseTitle: t.raw("grid.expenseTitle") as string,
          expenseBody: t("grid.expenseBody"),
          subject: t("requests.subject"),
          beneficiary: t("requests.beneficiary"),
          amount: t("record.amount"),
          rubric: t("record.rubric"),
          chooseRubric: t("requests.chooseRubric"),
          justification: t("requests.justification"),
          justificationHelper: t("requests.justificationHelper"),
          send: t("requests.submit"),
          cancel: t("grid.cancel"),
        }}
      />
      <p className="flex flex-wrap gap-x-5 gap-y-2 text-caption text-neutral-700">
        <span className="flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm bg-warning-soft ring-1 ring-warning-ink/40" />
          {t("grid.legendPending")}
        </span>
        <span>
          <span className="font-semibold text-success-ink">✓</span> {t("grid.legendDone")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm bg-info-soft ring-1 ring-neutral-300" />
          {t("grid.legendSunday")}
        </span>
      </p>
    </>
  );
}

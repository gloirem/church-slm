import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatMoney, formatMonthYear, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { closeMonth, decideCount, recordCount, reopenMonth } from "@/modules/finance/actions";
import { isEntryStatus, lastMonths } from "@/modules/finance/model";
import { CountMoney } from "@/modules/finance/count-money";
import { regulariseCount } from "@/modules/finance/detail-actions";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadAccountsOverview, loadClosings, loadCounts, loadPendingByMonth } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("closing.title") };
}

/** Month-end: close a month once every entry is decided, and count the cash against the journal. */
export default async function FinanceClosingPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const [accounts, closings, pending, counts, overview] = await Promise.all([loadAccounts(access), loadClosings(access), loadPendingByMonth(access), loadCounts(access), loadAccountsOverview(access, today, today)]);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const state = new Map(closings.map((closing) => [closing.month.slice(0, 7), closing]));
  const months = lastMonths(today, 13).slice(1);
  const tone = { pending: "warning", validated: "success", rejected: "danger" } as const;

  return (
    <>
      <PageHeader title={t("closing.title")} description={t("closing.body")} />
      <FinanceNav current="closing" access={access} />
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("closing.months")} description={t("closing.monthsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {months.map((month) => {
              const closing = state.get(month);
              const closed = closing?.status === "closed";
              const waiting = pending.get(month) ?? 0;
              return (
                <li key={month} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-body font-semibold text-neutral-900 capitalize">{formatMonthYear(month, locale)}</p>
                    <Badge tone={closed ? "success" : waiting > 0 ? "warning" : "neutral"}>{closed ? t("closing.closed") : waiting > 0 ? t("closing.waiting", { count: waiting }) : t("closing.open")}</Badge>
                  </div>
                  {closing && (
                    <p className="text-caption text-neutral-600">
                      {closed
                        ? t("closing.closedBy", { name: closing.closed_by_name ?? "—", date: formatShortDate(closing.closed_at, locale, church.timeZone) })
                        : t("closing.reopenedBy", { name: closing.reopened_by_name ?? "—", reason: closing.reopen_reason ?? "" })}
                      {closed && closing.income_usd !== null && ` · ${t("closing.totals", { income: formatMoney(Number(closing.income_usd), "USD", locale), expense: formatMoney(Number(closing.expense_usd), "USD", locale) })}`}
                    </p>
                  )}
                  {!closed && waiting === 0 && access.can("finance.manage") && (
                    <ActionForm action={closeMonth} labels={formLabels} submitLabel={t("closing.close")} variant="secondary" connected quiet confirm={t("closing.closeConfirm", { month: formatMonthYear(month, locale) })}>
                      <input type="hidden" name="month" value={month} />
                    </ActionForm>
                  )}
                  {closed && access.can("finance.authorize") && (
                    <details>
                      <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("closing.reopen")}</summary>
                      <div className="mt-2 max-w-md">
                        <ActionForm action={reopenMonth.bind(null, month)} labels={formLabels} submitLabel={t("closing.reopenConfirm")} variant="danger" connected quiet>
                          <Input id={`reason_${month}`} name="reason" label={t("closing.reason")} maxLength={300} required autoComplete="off" />
                        </ActionForm>
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
        <div className="flex flex-col gap-6">
          {access.can("finance.enter") && accounts.length > 0 && (
            <Panel title={t("counts.new")} description={t("counts.newBody")}>
              <ActionForm action={recordCount} labels={formLabels} submitLabel={t("counts.submit")} connected resetOnSuccess>
                <CountMoney
                  id="count"
                  amountName="counted"
                  accounts={accounts.map(({ id, name }) => ({ id, name }))}
                  balances={Object.fromEntries(overview.map((row) => [row.id, { USD: Number(row.balance_usd), CDF: Number(row.balance_cdf) }]))}
                  locale={locale}
                  startOpen
                  labels={{ account: t("record.account"), currency: t("record.currency"), amount: t("counts.counted"), open: t("notes.open"), help: t("notes.help"), note: t.raw("notes.note") as string, expected: t("counts.expected", { date: formatShortDate(today, locale, "UTC") }), gap: t("counts.gapNow"), exact: t("counts.noGap") }}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input id="counted_on" name="counted_on" type="date" label={t("record.date")} defaultValue={today} max={today} required />
                  <Input id="witness" name="witness" label={t("incomeSheet.witness")} maxLength={120} required autoComplete="off" />
                </div>
                <Input id="note" name="note" label={t("counts.reason")} helper={t("counts.reasonHelper")} maxLength={300} autoComplete="off" />
              </ActionForm>
            </Panel>
          )}
          <Panel title={t("counts.recent")}>
            {counts.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("counts.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {counts.map((count) => {
                  const status = isEntryStatus(count.status) ? count.status : "pending";
                  const gap = Math.round((count.counted - count.expected) * 100) / 100;
                  const money = (value: number) => formatMoney(value, count.currency === "CDF" ? "CDF" : "USD", locale);
                  return (
                    <li key={count.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-body-sm font-semibold text-neutral-900">
                          {accountName.get(count.account_id) ?? "—"} · {formatShortDate(count.counted_on, locale, "UTC")}
                        </p>
                        <Badge tone={tone[status]}>{t(`counts.status.${status}`)}</Badge>
                      </div>
                      <p className="text-body-sm text-neutral-900 tabular-nums">{t("counts.line", { counted: money(count.counted), expected: money(count.expected) })}</p>
                      <p className={`text-body-sm font-semibold tabular-nums ${gap === 0 ? "text-success-ink" : "text-danger-ink"}`}>{gap === 0 ? t("counts.noGap") : t("counts.gap", { gap: `${gap > 0 ? "+" : "−"}${money(Math.abs(gap))}` })}</p>
                      <p className="text-caption text-neutral-600">
                        {t("counts.by", { name: count.counted_by_name ?? "—", witness: count.witness ?? "—" })}
                        {count.note && ` · ${count.note}`}
                      </p>
                      {count.bills && typeof count.bills === "object" && (
                        <p className="text-caption text-neutral-600 tabular-nums">
                          {t("notes.counted")}{" "}
                          {Object.entries(count.bills as Record<string, number>)
                            .sort((a, b) => Number(b[0]) - Number(a[0]))
                            .map(([note, number]) => `${number} × ${formatNumber(Number(note), locale)}`)
                            .join(" · ")}
                        </p>
                      )}
                      {count.regularised_on && <p className="text-caption font-semibold text-success-ink">{t("counts.regularised", { date: formatShortDate(count.regularised_on, locale, "UTC"), name: count.regularised_by ?? "—" })}</p>}
                      {status === "validated" && gap !== 0 && !count.regularised_on && access.can("finance.manage") && count.counted_by !== access.userId && (
                        <ActionForm action={regulariseCount.bind(null, count.id)} labels={formLabels} submitLabel={t("counts.regularise")} variant="secondary" connected quiet confirm={t("counts.regulariseConfirm", { gap: `${gap > 0 ? "+" : "−"}${money(Math.abs(gap))}` })} />
                      )}
                      {status === "pending" && access.can("finance.validate") && count.counted_by !== access.userId && (
                        <span className="flex flex-wrap gap-2">
                          <ActionForm action={decideCount.bind(null, count.id, "validated")} labels={formLabels} submitLabel={t("counts.check")} variant="secondary" connected quiet />
                          <ActionForm action={decideCount.bind(null, count.id, "rejected")} labels={formLabels} submitLabel={t("entries.reject")} variant="ghost" connected quiet />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

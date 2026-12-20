import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatMoney, formatMonthYear, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { closeMonth, decideCount, recordCount, reopenMonth } from "@/modules/finance/actions";
import { CURRENCIES, isEntryStatus, lastMonths } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadClosings, loadCounts, loadPendingByMonth } from "@/modules/finance/queries";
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
  const [accounts, closings, pending, counts] = await Promise.all([loadAccounts(access), loadClosings(access), loadPendingByMonth(access), loadCounts(access)]);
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
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select id="account_id" name="account_id" label={t("record.account")} defaultValue={accounts[0]?.id}>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                  <Select id="currency" name="currency" label={t("record.currency")} defaultValue="USD">
                    {CURRENCIES.map((currency) => (
                      <option key={currency}>{currency}</option>
                    ))}
                  </Select>
                  <Input id="counted" name="counted" inputMode="decimal" label={t("counts.counted")} required autoComplete="off" />
                  <Input id="counted_on" name="counted_on" type="date" label={t("record.date")} defaultValue={today} max={today} required />
                  <Input id="witness" name="witness" label={t("incomeSheet.witness")} maxLength={120} required autoComplete="off" />
                  <Input id="note" name="note" label={t("transfers.note")} maxLength={300} autoComplete="off" />
                </div>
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

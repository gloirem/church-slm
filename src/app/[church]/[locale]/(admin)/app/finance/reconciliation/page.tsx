import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatMoney, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { decideReconciliation, reconcileAccount } from "@/modules/finance/actions";
import { CURRENCIES, isEntryStatus, signedSum } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadReconciliations, loadUncleared } from "@/modules/finance/queries";
import { ReconcileFields } from "@/modules/finance/reconcile-fields";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("reconciliation.title") };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** An account against its statement: tick what the statement shows, compare the balances, have another person check it. */
export default async function FinanceReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  const [accounts, history] = await Promise.all([loadAccounts(access), loadReconciliations(access)]);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const accountId = UUID_SCHEMA.safeParse(one(query.account)).success && accountName.has(one(query.account)!) ? one(query.account)! : null;
  const currency = one(query.currency) === "CDF" ? "CDF" : "USD";
  const until = DATE.test(one(query.date) ?? "") && one(query.date)! <= today ? one(query.date)! : today;
  const open = accountId && access.can("finance.enter") ? await loadUncleared(access, accountId, currency, until) : null;
  const waiting = accountId ? history.find((row) => row.account_id === accountId && row.currency === currency && row.status === "pending") : undefined;
  const tone = { pending: "warning", validated: "success", rejected: "danger" } as const;
  const money = (value: number, code: string) => formatMoney(value, code === "CDF" ? "CDF" : "USD", locale);

  return (
    <>
      <PageHeader title={t("reconciliation.title")} description={t("reconciliation.body")} />
      <FinanceNav current="reconciliation" access={access} />
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          {access.can("finance.enter") && (
            <Panel title={t("reconciliation.choose")}>
              <form method="get" className="flex flex-wrap items-end gap-3">
                <Select id="account" name="account" label={t("record.account")} defaultValue={accountId ?? accounts.find((account) => account.kind === "bank")?.id ?? accounts[0]?.id}>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </Select>
                <Select id="currency" name="currency" label={t("record.currency")} defaultValue={currency}>
                  {CURRENCIES.map((code) => (
                    <option key={code}>{code}</option>
                  ))}
                </Select>
                <Input id="date" name="date" type="date" label={t("reconciliation.statementDate")} defaultValue={until} max={today} required />
                <button type="submit" className={buttonClasses("primary")}>
                  {t("reconciliation.open")}
                </button>
              </form>
            </Panel>
          )}
          {accountId && open && (
            <Panel title={t("reconciliation.statementOf", { account: accountName.get(accountId) ?? "", date: formatShortDate(until, locale, "UTC") })} description={t("reconciliation.book", { amount: money(open.book, currency) })}>
              {waiting ? (
                <Notice tone="pending">{t("reconciliation.waiting")}</Notice>
              ) : (
                <ActionForm action={reconcileAccount} labels={formLabels} submitLabel={t("reconciliation.submit")} connected resetOnSuccess>
                  <input type="hidden" name="account_id" value={accountId} />
                  <input type="hidden" name="currency" value={currency} />
                  <input type="hidden" name="statement_date" value={until} />
                  <ReconcileFields
                    entries={open.entries}
                    openBalance={Math.round((open.book - signedSum(open.entries)) * 100) / 100}
                    currency={currency}
                    locale={locale}
                    labels={{
                      statement: t("reconciliation.statement"),
                      statementHelper: t("reconciliation.statementHelper"),
                      tick: t("reconciliation.tick"),
                      date: t("entries.date"),
                      entry: t("entries.what"),
                      amount: t("record.amount"),
                      ticked: t("reconciliation.ticked"),
                      difference: t("reconciliation.difference"),
                      balanced: t("reconciliation.balanced"),
                      all: t("reconciliation.all"),
                      none: t("reconciliation.none"),
                      nothing: t("reconciliation.nothing"),
                    }}
                  />
                  <Input id="note" name="note" label={t("reconciliation.note")} helper={t("reconciliation.noteHelper")} maxLength={300} autoComplete="off" />
                </ActionForm>
              )}
            </Panel>
          )}
        </div>
        <Panel title={t("reconciliation.history")}>
          {history.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("reconciliation.noHistory")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {history.map((row) => {
                const status = isEntryStatus(row.status) ? row.status : "pending";
                return (
                  <li key={row.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-body-sm font-semibold text-neutral-900">
                        {accountName.get(row.account_id) ?? "—"} · {formatShortDate(row.statement_date, locale, "UTC")}
                      </p>
                      <Badge tone={tone[status]}>{t(`counts.status.${status}`)}</Badge>
                    </div>
                    <p className="text-body-sm tabular-nums text-neutral-900">{t("reconciliation.line", { statement: money(row.statement_balance, row.currency), ticked: money(row.cleared_balance, row.currency), book: money(row.book_balance, row.currency) })}</p>
                    <p className={`text-body-sm font-semibold tabular-nums ${row.difference === 0 ? "text-success-ink" : "text-danger-ink"}`}>
                      {row.difference === 0 ? t("reconciliation.balanced") : t("counts.gap", { gap: `${row.difference > 0 ? "+" : "−"}${money(Math.abs(row.difference), row.currency)}` })}
                    </p>
                    <p className="text-caption text-neutral-600">
                      {t("reconciliation.by", { name: row.prepared_by_name ?? "—" })}
                      {row.validated_by_name && ` · ${t("reconciliation.checkedBy", { name: row.validated_by_name })}`}
                      {row.note && ` · ${row.note}`}
                    </p>
                    {status === "pending" && access.can("finance.validate") && row.prepared_by !== access.userId && (
                      <span className="flex flex-wrap gap-2">
                        <ActionForm action={decideReconciliation.bind(null, row.id, "validated")} labels={formLabels} submitLabel={t("counts.check")} variant="secondary" connected quiet />
                        <ActionForm action={decideReconciliation.bind(null, row.id, "rejected")} labels={formLabels} submitLabel={t("entries.reject")} variant="ghost" connected quiet />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

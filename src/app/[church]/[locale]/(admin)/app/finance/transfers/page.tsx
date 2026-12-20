import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatMoney, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { decideEntry, recordTransfer } from "@/modules/finance/actions";
import { CURRENCIES, isEntryStatus } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadLatestRate, loadTransfers } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("transfers.title") };
}

/** Moving money between accounts, or changing dollars into francs and back. Effective once someone else validates it. */
export default async function FinanceTransfersPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const [accounts, transfers, rate] = await Promise.all([loadAccounts(access), loadTransfers(access), loadLatestRate(access)]);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const money = (amount: number, currency: string) => formatMoney(Number(amount), currency === "CDF" ? "CDF" : "USD", locale);
  const tone = { pending: "warning", validated: "success", rejected: "danger" } as const;
  const accountOptions = accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name}
    </option>
  ));

  return (
    <>
      <PageHeader title={t("transfers.title")} description={t("transfers.body")} />
      <FinanceNav current="transfers" canManage={access.can("finance.manage")} />
      <div className="grid gap-6 xl:grid-cols-[2fr_3fr] [&>*]:min-w-0">
        {access.can("finance.enter") && accounts.length > 0 ? (
          <Panel title={t("transfers.new")}>
            <ActionForm action={recordTransfer} labels={formLabels} submitLabel={t("transfers.submit")} connected resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select id="from_account" name="from_account" label={t("transfers.from")} defaultValue={accounts[0]?.id}>
                  {accountOptions}
                </Select>
                <Select id="from_currency" name="from_currency" label={t("transfers.fromCurrency")} defaultValue="USD">
                  {CURRENCIES.map((currency) => (
                    <option key={currency}>{currency}</option>
                  ))}
                </Select>
                <Select id="to_account" name="to_account" label={t("transfers.to")} defaultValue={accounts[1]?.id ?? accounts[0]?.id}>
                  {accountOptions}
                </Select>
                <Select id="to_currency" name="to_currency" label={t("transfers.toCurrency")} defaultValue="USD">
                  {CURRENCIES.map((currency) => (
                    <option key={currency}>{currency}</option>
                  ))}
                </Select>
                <Input id="amount" name="amount" inputMode="decimal" label={t("transfers.amount")} required autoComplete="off" />
                <Input id="rate" name="rate" inputMode="decimal" label={t("transfers.rate")} helper={t("transfers.rateHelper")} defaultValue={rate ? String(rate) : ""} autoComplete="off" />
                <Input id="entry_date" name="entry_date" type="date" label={t("record.date")} defaultValue={today} max={today} required />
                <Input id="note" name="note" label={t("transfers.note")} maxLength={200} autoComplete="off" />
              </div>
              <p className="text-body-sm text-neutral-600">{t("transfers.afterSave")}</p>
            </ActionForm>
          </Panel>
        ) : (
          <Panel title={t("transfers.new")}>
            <p className="text-body-sm text-neutral-600">{accounts.length === 0 ? t("empty.body") : t("income.readOnly")}</p>
          </Panel>
        )}
        <Panel title={t("transfers.recent")}>
          {transfers.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("transfers.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {transfers.map(({ out, into }) => {
                const status = isEntryStatus(out.status) ? out.status : "pending";
                const exchange = out.currency !== into.currency;
                return (
                  <li key={out.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-body-sm font-semibold text-neutral-900">
                        {accountName.get(out.account_id) ?? "—"} → {accountName.get(into.account_id) ?? "—"}
                      </p>
                      <Badge tone={tone[status]}>{t(`status.${status}`)}</Badge>
                    </div>
                    <p className="text-body-sm text-neutral-900 tabular-nums">
                      {money(out.amount, out.currency)}
                      {exchange && ` → ${money(into.amount, into.currency)}`}
                    </p>
                    <p className="text-caption text-neutral-600">
                      {formatShortDate(out.entry_date, locale, "UTC")} · {exchange ? t("transfers.exchange") : t("transfers.transfer")} · {out.entered_by_name ?? "—"}
                    </p>
                    {status === "pending" && access.can("finance.validate") && out.entered_by !== access.userId && (
                      <span className="mt-1 flex flex-wrap items-start gap-2">
                        <ActionForm action={decideEntry.bind(null, out.id, "validated")} labels={formLabels} submitLabel={t("entries.validate")} variant="secondary" connected quiet />
                        <details>
                          <summary className="cursor-pointer py-2 text-caption font-semibold text-neutral-700">{t("entries.reject")}</summary>
                          <ActionForm action={decideEntry.bind(null, out.id, "rejected")} labels={formLabels} submitLabel={t("entries.rejectConfirm")} variant="danger" connected quiet>
                            <Input id={`r_${out.id}`} name="reason" label={t("entries.reason")} maxLength={300} required autoComplete="off" />
                          </ActionForm>
                        </details>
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

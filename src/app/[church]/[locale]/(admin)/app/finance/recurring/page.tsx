import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate, formatMoney } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { saveRecurringItem } from "@/modules/finance/actions";
import { CURRENCIES, EXPENSE_KINDS, FREQUENCIES, isFrequency, isRubric, occurrences, RUBRICS, supplierState } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadRecurringItems, loadSupplierSchedule } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("recurring.title") };
}

type Item = Awaited<ReturnType<typeof loadRecurringItems>>[number];

/** Fixed costs and current expenses on a schedule, and what falls due in the next 60 days. */
export default async function FinanceRecurringPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + 60 * 86400000).toISOString().slice(0, 10);
  const [accounts, items, suppliers] = await Promise.all([loadAccounts(access), loadRecurringItems(access), loadSupplierSchedule(access)]);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const canManage = access.can("finance.manage");
  const money = (amount: number, currency: string) => formatMoney(amount, currency === "CDF" ? "CDF" : "USD", locale);
  const owed = suppliers.filter((payment) => payment.due_on <= horizon && ["upcoming", "toValidate"].includes(supplierState(payment, today)));
  const due = items
    .filter((item) => item.active)
    .flatMap((item) => occurrences(item, today, horizon).map((date) => ({ date, item: { label: item.label, amount: item.amount, currency: item.currency } })))
    .concat(owed.map((payment) => ({ date: payment.due_on, item: { label: `${payment.label} · ${payment.purchase}`, amount: payment.amount, currency: payment.currency } })))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.item.label.localeCompare(b.item.label)));
  const total = (currency: string) => due.filter((row) => row.item.currency === currency).reduce((sum, row) => sum + row.item.amount, 0);
  const fields = (item: Item | null) => (
    <>
      <Input id={`label_${item?.id ?? "new"}`} name="label" label={t("recurring.label")} defaultValue={item?.label ?? ""} maxLength={160} required autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select id={`kind_${item?.id ?? "new"}`} name="expense_kind" label={t("recurring.kind")} defaultValue={item?.expense_kind ?? "fixe"}>
          {EXPENSE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`kinds.${kind}`)}
            </option>
          ))}
        </Select>
        <Select id={`rubric_${item?.id ?? "new"}`} name="rubric" label={t("record.rubric")} defaultValue={item?.rubric ?? "fixes"}>
          {RUBRICS.map((key) => (
            <option key={key} value={key}>
              {t(`rubrics.${key}`)}
            </option>
          ))}
        </Select>
        <Input id={`amount_${item?.id ?? "new"}`} name="amount" inputMode="decimal" label={t("record.amount")} defaultValue={item ? String(item.amount) : ""} required autoComplete="off" />
        <Select id={`currency_${item?.id ?? "new"}`} name="currency" label={t("record.currency")} defaultValue={item?.currency ?? "USD"}>
          {CURRENCIES.map((currency) => (
            <option key={currency}>{currency}</option>
          ))}
        </Select>
        <Select id={`frequency_${item?.id ?? "new"}`} name="frequency" label={t("recurring.frequency")} defaultValue={item?.frequency ?? "mensuel"}>
          {FREQUENCIES.map((frequency) => (
            <option key={frequency} value={frequency}>
              {t(`frequencies.${frequency}`)}
            </option>
          ))}
        </Select>
        <Input id={`starts_${item?.id ?? "new"}`} name="starts_on" type="date" label={t("recurring.startsOn")} helper={t("recurring.startsOnHelper")} defaultValue={item?.starts_on ?? today} required />
        <Select id={`account_${item?.id ?? "new"}`} name="account_id" label={t("record.account")} defaultValue={item?.account_id ?? accounts[0]?.id}>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </Select>
        <Select id={`active_${item?.id ?? "new"}`} name="active" label={t("recurring.state")} defaultValue={item && !item.active ? "off" : "on"}>
          <option value="on">{t("recurring.active")}</option>
          <option value="off">{t("recurring.paused")}</option>
        </Select>
      </div>
    </>
  );

  return (
    <>
      <PageHeader title={t("recurring.title")} description={t("recurring.body")} />
      <FinanceNav current="recurring" access={access} />
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <Panel title={t("recurring.list", { count: items.length })}>
          {items.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("recurring.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {items.map((item) => {
                const next = item.active ? occurrences(item, today, horizon)[0] : undefined;
                return (
                  <li key={item.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-body font-semibold text-neutral-900">{item.label}</p>
                      <p className="text-body font-semibold text-neutral-900 tabular-nums">{money(item.amount, item.currency)}</p>
                    </div>
                    <p className="text-body-sm text-neutral-600">
                      {[isFrequency(item.frequency) ? t(`frequencies.${item.frequency}`) : null, isRubric(item.rubric) ? t(`rubrics.${item.rubric}`) : null, accountName.get(item.account_id), next ? t("recurring.next", { date: formatLongDate(next, locale, "UTC") }) : null].filter(Boolean).join(" · ")}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge tone={item.active ? "success" : "neutral"}>{item.active ? t("recurring.active") : t("recurring.paused")}</Badge>
                      {canManage && (
                        <details className="w-full">
                          <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("recurring.edit")}</summary>
                          <div className="mt-3">
                            <ActionForm action={saveRecurringItem.bind(null, item.id)} labels={formLabels} submitLabel={t("recurring.save")} connected>
                              {fields(item)}
                            </ActionForm>
                          </div>
                        </details>
                      )}
                      <DeleteRecord kind="recurring" id={item.id} allowed={canManage} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel title={t("recurring.calendar")} description={t("recurring.calendarBody", { usd: money(total("USD"), "USD"), cdf: money(total("CDF"), "CDF") })}>
            {due.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("recurring.nothingDue")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {due.slice(0, 40).map((row, index) => (
                  <li key={index} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0">
                      <span className="block truncate text-body-sm font-medium text-neutral-900">{row.item.label}</span>
                      <span className="block text-caption text-neutral-600">{formatLongDate(row.date, locale, "UTC")}</span>
                    </span>
                    <span className="shrink-0 text-body-sm font-semibold tabular-nums">{money(row.item.amount, row.item.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {canManage && accounts.length > 0 && (
            <Panel title={t("recurring.new")} description={t("recurring.newBody")}>
              <ActionForm action={saveRecurringItem.bind(null, null)} labels={formLabels} submitLabel={t("recurring.add")} connected resetOnSuccess>
                {fields(null)}
              </ActionForm>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

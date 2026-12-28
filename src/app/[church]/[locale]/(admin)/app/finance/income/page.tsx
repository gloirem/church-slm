import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate, formatMoney, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { recordCollection } from "@/modules/finance/actions";
import { cancelCollection, validateTogether } from "@/modules/finance/detail-actions";
import { INCOME_CATEGORIES, MAIN_INCOME, OCCASIONS, occasionKey } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadCollections } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("incomeSheet.title") };
}

/** Income sheet: what was received at a service or outside one. Each amount becomes an entry awaiting validation. */
export default async function FinanceIncomePage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const [accounts, sheets] = await Promise.all([loadAccounts(access), loadCollections(access)]);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const sunday = new Date(`${today}T12:00:00Z`).getUTCDay() === 0;
  const row = (category: string) => {
    const index = (INCOME_CATEGORIES as readonly string[]).indexOf(category);
    return (
      <tr key={category} className="border-b border-neutral-200 last:border-0">
        <th scope="row" className="py-2 pr-3 text-left text-body-sm font-medium text-neutral-900">
          {category}
        </th>
        <td className="px-1 py-2">
          <input name={`usd_${index}`} inputMode="decimal" placeholder="0" aria-label={t("incomeSheet.inDollars", { category })} autoComplete="off" className="min-h-11 w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 text-right text-body tabular-nums focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none" />
        </td>
        <td className="py-2 pl-1">
          <input name={`cdf_${index}`} inputMode="numeric" placeholder="0" aria-label={t("incomeSheet.inFrancs", { category })} autoComplete="off" className="min-h-11 w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 text-right text-body tabular-nums focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none" />
        </td>
      </tr>
    );
  };

  return (
    <>
      <PageHeader title={t("incomeSheet.title")} description={t("incomeSheet.body")} />
      <FinanceNav current="income" access={access} />
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        {access.can("finance.enter") && accounts.length > 0 ? (
          <Panel title={t("incomeSheet.new")}>
            <ActionForm action={recordCollection} labels={formLabels} submitLabel={t("incomeSheet.submit")} connected resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input id="received_on" name="received_on" type="date" label={t("incomeSheet.date")} defaultValue={today} max={today} required />
                <Select id="occasion" name="occasion" label={t("incomeSheet.occasion")} defaultValue={sunday ? OCCASIONS[0] : "Hors culte"}>
                  {OCCASIONS.map((occasion) => (
                    <option key={occasion} value={occasion}>
                      {t(`occasions.${occasionKey(occasion)}`)}
                    </option>
                  ))}
                </Select>
                <Select id="account_id" name="account_id" label={t("record.account")} defaultValue={accounts[0]?.id}>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </Select>
                <Input id="witness" name="witness" label={t("incomeSheet.witness")} helper={t("incomeSheet.witnessHelper")} maxLength={120} autoComplete="off" />
              </div>
              <Input id="handed_by" name="handed_by" label={t("incomeSheet.handedBy")} helper={t("incomeSheet.handedByHelper")} maxLength={160} autoComplete="off" />
              <table className="w-full">
                <thead>
                  <tr className="border-b border-neutral-200 text-caption tracking-wide text-neutral-600 uppercase">
                    <th className="py-2 pr-3 text-left font-medium">{t("record.category")}</th>
                    <th className="px-1 py-2 text-right font-medium">{t("incomeSheet.dollars")}</th>
                    <th className="py-2 pl-1 text-right font-medium">{t("incomeSheet.francs")}</th>
                  </tr>
                </thead>
                <tbody>{MAIN_INCOME.map(row)}</tbody>
              </table>
              <details>
                <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("incomeSheet.more")}</summary>
                <table className="w-full">
                  <tbody>{INCOME_CATEGORIES.filter((category) => !(MAIN_INCOME as readonly string[]).includes(category)).map(row)}</tbody>
                </table>
              </details>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input id="attendance" name="attendance" inputMode="numeric" label={t("incomeSheet.attendance")} helper={t("incomeSheet.optional")} autoComplete="off" />
                <Input id="remark" name="remark" label={t("incomeSheet.remark")} helper={t("incomeSheet.optional")} maxLength={300} autoComplete="off" />
              </div>
              <p className="text-body-sm text-neutral-600">{t("incomeSheet.afterSave")}</p>
            </ActionForm>
          </Panel>
        ) : (
          <Panel title={t("incomeSheet.new")}>
            <p className="text-body-sm text-neutral-600">{accounts.length === 0 ? t("empty.body") : t("incomeSheet.readOnly")}</p>
          </Panel>
        )}
        <Panel title={t("incomeSheet.recent")}>
          {sheets.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("incomeSheet.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {sheets.map((sheet) => (
                <li key={sheet.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-body-sm font-semibold text-neutral-900">{t(`occasions.${occasionKey(sheet.occasion)}`)}</p>
                    <p className="text-body-sm font-semibold text-success-ink tabular-nums">
                      {[sheet.usd > 0 ? formatMoney(sheet.usd, "USD", locale) : null, sheet.cdf > 0 ? formatMoney(sheet.cdf, "CDF", locale) : null].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                  <p className="text-caption text-neutral-600">
                    {formatLongDate(sheet.received_on, locale, "UTC")} · {accountName.get(sheet.account_id) ?? "—"}
                    {sheet.witness && ` · ${t("incomeSheet.witnessShort", { name: sheet.witness })}`}
                    {sheet.handed_by && ` · ${t("incomeSheet.handedByShort", { name: sheet.handed_by })}`}
                    {sheet.attendance !== null && ` · ${t("incomeSheet.people", { count: sheet.attendance })}`}
                    {sheet.recorded_by_name && ` · ${t("incomeSheet.by", { name: sheet.recorded_by_name })}`}
                    {sheet.remark && ` · ${sheet.remark}`}
                  </p>
                  {!sheet.cancelled_on && sheet.detail.length > 1 && <p className="text-caption text-neutral-600 tabular-nums">{sheet.detail.map((line) => `${line.category} ${formatMoney(line.amount, line.currency === "CDF" ? "CDF" : "USD", locale)}`).join(" · ")}</p>}
                  {sheet.cancelled_on && <p className="text-caption text-neutral-600">{t("incomeSheet.cancelledBy", { name: sheet.cancelled_by_name ?? "—", date: formatShortDate(sheet.cancelled_on, locale, "UTC"), detail: sheet.cancelled_detail ?? "" })}</p>}
                  <p className="flex flex-wrap gap-2">
                    {sheet.cancelled_on && <Badge tone="danger">{t("incomeSheet.cancelled")}</Badge>}
                    {sheet.pending > 0 && <Badge tone="warning">{t("incomeSheet.pending", { count: sheet.pending })}</Badge>}
                    {!sheet.cancelled_on && sheet.rejected > 0 && <Badge tone="danger">{t("incomeSheet.rejected", { count: sheet.rejected })}</Badge>}
                    {sheet.pending === 0 && sheet.rejected === 0 && <Badge tone="success">{t("status.validated")}</Badge>}
                  </p>
                  {sheet.pending > 0 && (
                    <div className="flex flex-wrap items-start gap-2 pt-1">
                      {access.can("finance.validate") && sheet.recorded_by !== access.userId && <ActionForm action={validateTogether.bind(null, "collection_id", sheet.id)} labels={formLabels} submitLabel={t("incomeSheet.validateAll")} variant="secondary" connected quiet />}
                      {sheet.pending === sheet.lines && (access.can("finance.validate") || (access.can("finance.enter") && sheet.recorded_by === access.userId)) && (
                        <ActionForm action={cancelCollection.bind(null, sheet.id)} labels={formLabels} submitLabel={t("incomeSheet.cancel")} variant="ghost" connected quiet confirm={t("incomeSheet.cancelConfirm")} />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

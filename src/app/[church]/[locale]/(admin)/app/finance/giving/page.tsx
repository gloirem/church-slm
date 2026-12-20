import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { decideEntry, recordGift } from "@/modules/finance/actions";
import { CURRENCIES, fullName, INCOME_CATEGORIES } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { PaymentFields, paymentLabel } from "@/modules/finance/payment-fields";
import { PrintButton } from "@/modules/finance/print-button";
import { findGivers, loadAccounts, loadGivingStatement, loadReceipt, loadRecentGifts } from "@/modules/finance/queries";
import { ReceiptView } from "@/modules/finance/receipt-view";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("giving.title") };
}

/** Giving by named givers: find the giver, record the gift, see their year, print their receipts. Finance roles only. */
export default async function FinanceGivingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.giving")) return <NoAccess />;
  if (!access.connected || !access.supabase) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  const today = todayIn(church.timeZone);
  const thisYear = Number(today.slice(0, 4));

  const receiptId = one(query.receipt);
  if (receiptId && UUID_SCHEMA.safeParse(receiptId).success) {
    const receipt = await loadReceipt(access.supabase, receiptId);
    if (!receipt) return <NoAccess />;
    return (
      <>
        <div className="flex flex-wrap justify-between gap-3 print:hidden">
          <Link href={`/app/finance/giving${one(query.person) ? `?person=${one(query.person)}` : ""}`} className={buttonClasses("secondary")}>
            {t("giving.back")}
          </Link>
          <PrintButton label={t("reports.print")} />
        </div>
        <ReceiptView receipt={receipt} church={church} locale={locale} />
      </>
    );
  }

  const search = (one(query.q) ?? "").slice(0, 60);
  const personId = UUID_SCHEMA.safeParse(one(query.person)).success ? one(query.person)! : null;
  const askedYear = Number(one(query.year));
  const year = Number.isInteger(askedYear) && askedYear >= 2020 && askedYear <= thisYear ? askedYear : thisYear;
  const [givers, recent, accounts, statement] = await Promise.all([
    findGivers(access, search),
    loadRecentGifts(access),
    loadAccounts(access),
    personId ? loadGivingStatement(access, personId, year) : Promise.resolve(null),
  ]);
  const tone = { pending: "warning", validated: "success", rejected: "danger" } as const;
  const labels = new Map<string, string | null>();
  for (const row of [...recent, ...(statement?.gifts ?? [])]) labels.set(row.id, await paymentLabel(row));

  return (
    <>
      <PageHeader title={t("giving.title")} description={t("giving.body")} />
      <FinanceNav current="giving" access={access} />
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          <Panel title={t("giving.find")}>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <Input id="q" name="q" type="search" label={t("giving.search")} helper={t("giving.searchHelper")} defaultValue={search} maxLength={60} autoComplete="off" />
              <button type="submit" className={buttonClasses("primary")}>
                {t("giving.searchSubmit")}
              </button>
            </form>
            {search.trim().length >= 2 && (
              givers.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("giving.noGiver")}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {givers.map((giver) => (
                    <li key={giver.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span>
                        <span className="block text-body-sm font-semibold text-neutral-900">{fullName(giver)}</span>
                        <span className="block text-caption text-neutral-600">{[giver.member_number, giver.branch_name].filter(Boolean).join(" · ")}</span>
                      </span>
                      <Link href={`/app/finance/giving?person=${giver.id}`} className={buttonClasses("secondary", "min-h-9 px-3 py-1 text-body-sm")}>
                        {t("giving.open")}
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            )}
          </Panel>

          {statement && (
            <Panel title={fullName(statement.person)} description={[statement.person.member_number, t("giving.yearOf", { year })].filter(Boolean).join(" · ")}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <nav aria-label={t("budgetPage.yearLabel")} className="flex flex-wrap gap-2">
                  {[thisYear - 1, thisYear].map((value) => (
                    <Link key={value} href={`/app/finance/giving?person=${statement.person.id}&year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
                      {value}
                    </Link>
                  ))}
                </nav>
                <PrintButton label={t("giving.printStatement")} />
              </div>
              <dl className="flex flex-wrap gap-3">
                {(statement.totals.length === 0 ? [{ currency: "USD" as const, amount: 0 }] : statement.totals).map((total) => (
                  <div key={total.currency} className="rounded-lg border border-neutral-200 px-4 py-3">
                    <dt className="text-caption text-neutral-600">{t("giving.total", { currency: total.currency })}</dt>
                    <dd className="font-display text-h3 font-semibold tabular-nums">{formatMoney(Number(total.amount), total.currency, locale)}</dd>
                  </div>
                ))}
              </dl>
              {statement.gifts.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("giving.noGift")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-body-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                        <th className="py-2 pr-3 font-medium">{t("entries.date")}</th>
                        <th className="px-3 py-2 font-medium">{t("record.category")}</th>
                        <th className="px-3 py-2 text-right font-medium">{t("record.amount")}</th>
                        <th className="py-2 pl-3 font-medium">{t("giving.receipt")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {statement.gifts.map((gift) => (
                        <tr key={gift.id} className="border-b border-neutral-200 align-top last:border-0">
                          <td className="py-2 pr-3 whitespace-nowrap text-neutral-600 tabular-nums">{formatShortDate(gift.entry_date, locale, "UTC")}</td>
                          <td className="px-3 py-2">
                            <span className="font-medium text-neutral-900">{gift.category}</span>
                            {labels.get(gift.id) && <span className="block text-caption text-neutral-600">{labels.get(gift.id)}</span>}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums">{formatMoney(Number(gift.amount), gift.currency, locale)}</td>
                          <td className="py-2 pl-3">
                            {gift.receipt_number ? (
                              <Link href={`/app/finance/giving?receipt=${gift.id}&person=${statement.person.id}`} className="font-semibold text-link underline underline-offset-4 print:no-underline">
                                {gift.receipt_number}
                              </Link>
                            ) : (
                              <Badge tone="warning">{t("status.pending")}</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {statement && access.can("finance.enter") && accounts.length > 0 && (
            <Panel title={t("giving.record", { name: fullName(statement.person) })} description={t("giving.recordBody")}>
              <ActionForm action={recordGift.bind(null, statement.person.id)} labels={formLabels} submitLabel={t("giving.submit")} connected resetOnSuccess>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select id="category" name="category" label={t("record.category")} defaultValue="Dîme">
                    {INCOME_CATEGORIES.map((category) => (
                      <option key={category}>{category}</option>
                    ))}
                  </Select>
                  <Select id="account_id" name="account_id" label={t("record.account")} defaultValue={accounts[0]?.id}>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                  <Input id="amount" name="amount" inputMode="decimal" label={t("record.amount")} required autoComplete="off" />
                  <Select id="currency" name="currency" label={t("record.currency")} defaultValue="USD">
                    {CURRENCIES.map((currency) => (
                      <option key={currency}>{currency}</option>
                    ))}
                  </Select>
                  <Input id="entry_date" name="entry_date" type="date" label={t("record.date")} defaultValue={today} max={today} required />
                </div>
                <PaymentFields id="gift" />
                <Textarea id="note" name="note" rows={2} label={t("record.note")} maxLength={300} />
              </ActionForm>
            </Panel>
          )}
        </div>

        <Panel title={t("giving.recent")} description={t("giving.recentBody")}>
          {recent.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("giving.noRecent")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {recent.map((gift) => {
                const status = gift.status === "validated" || gift.status === "rejected" ? gift.status : "pending";
                return (
                  <li key={gift.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link href={`/app/finance/giving?person=${gift.person_id}`} className="text-body-sm font-semibold text-link underline underline-offset-4">
                        {gift.giver}
                      </Link>
                      <span className="text-body-sm font-semibold text-success-ink tabular-nums">{formatMoney(gift.amount, gift.currency === "CDF" ? "CDF" : "USD", locale)}</span>
                    </div>
                    <p className="text-caption text-neutral-600">{[formatShortDate(gift.entry_date, locale, "UTC"), gift.category, labels.get(gift.id), gift.receipt_number].filter(Boolean).join(" · ")}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={tone[status]}>{t(`status.${status}`)}</Badge>
                      {status === "pending" && access.can("finance.validate") && gift.entered_by !== access.userId && (
                        <ActionForm action={decideEntry.bind(null, gift.id, "validated")} labels={formLabels} submitLabel={t("entries.validate")} variant="secondary" connected quiet />
                      )}
                    </div>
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

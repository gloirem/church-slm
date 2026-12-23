import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { ChosenOperator, GiveByPhone } from "@/modules/finance/give-by-phone";
import { declareGift } from "@/modules/finance/mobile-actions";
import { CURRENCIES, MAIN_INCOME, OPERATOR_NAMES } from "@/modules/finance/model";
import { PrintButton } from "@/modules/finance/print-button";
import { loadGiftDesk, loadMyGiving } from "@/modules/finance/queries";
import { ReceiptView } from "@/modules/finance/receipt-view";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance.myGiving");
  return { title: t("title") };
}

/** The member's own gifts, confirmed by the finance team, with their receipts. Nobody else's. */
export default async function MyGivingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance.myGiving")]);
  await connection();
  const thisYear = Number(todayIn(church.timeZone).slice(0, 4));
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= thisYear ? asked : thisYear;
  const receiptId = typeof query.receipt === "string" && UUID_SCHEMA.safeParse(query.receipt).success ? query.receipt : null;
  const mine = await loadMyGiving(church.slug, year, receiptId);
  if (mine.state === "preview" || mine.state === "signedOut") return null;
  const access = await getMembersAccess(church.slug);
  const [desk, g, f, formLabels] = await Promise.all([loadGiftDesk(access), getTranslations("finance.give"), getTranslations("finance"), getFormLabels()]);
  const today = todayIn(church.timeZone);
  const canDeclare = mine.state === "ready";
  const give = desk && desk.numbers.length > 0 && !receiptId && (
    <Panel title={g("title")} description={g("body")}>
      <GiveByPhone
        numbers={desk.numbers}
        labels={{ choose: g("choose"), sendTo: g("sendTo"), holder: g("holder"), copy: g("copy"), copied: g("copied"), steps: [g("step1"), g("step2"), canDeclare ? g("step3") : g("step3Office")], sent: g("sent") }}
      >
        {canDeclare && (
          <ActionForm action={declareGift} labels={{ ...formLabels, saved: g("thanks") }} submitLabel={g("submit")} connected resetOnSuccess className="flex flex-col gap-4">
            <ChosenOperator />
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
              <Input id="gift_amount" name="amount" label={g("amount")} inputMode="decimal" autoComplete="off" required />
              <Select id="gift_currency" name="currency" label={f("record.currency")} defaultValue="USD">
                {CURRENCIES.map((code) => <option key={code}>{code}</option>)}
              </Select>
            </div>
            <Select id="gift_category" name="category" label={g("category")} defaultValue={MAIN_INCOME[0]}>
              {MAIN_INCOME.map((category) => <option key={category}>{category}</option>)}
            </Select>
            <Input id="gift_reference" name="reference" label={g("reference")} helper={g("referenceHelp")} autoComplete="off" autoCapitalize="characters" maxLength={60} required />
            <Input id="gift_date" name="sent_on" type="date" label={g("sentOn")} defaultValue={today} max={today} required />
          </ActionForm>
        )}
      </GiveByPhone>
    </Panel>
  );
  if (mine.state === "noRecord" || !mine.statement) {
    return give ? (
      <>
        <PageHeader title={t("title")} />
        {give}
        <p className="text-body-sm text-neutral-600">{t("noRecord")}</p>
      </>
    ) : (
      <EmptyState title={t("title")} description={t("noRecord")} />
    );
  }
  if (receiptId && mine.receipt) {
    return (
      <>
        <div className="flex flex-wrap justify-between gap-3 print:hidden">
          <Link href={`/me/giving?year=${year}`} className={buttonClasses("secondary")}>
            {t("backToList")}
          </Link>
          <PrintButton label={t("print")} />
        </div>
        <ReceiptView receipt={mine.receipt} church={church} locale={locale} />
      </>
    );
  }
  const statement = mine.statement;

  return (
    <>
      <PageHeader title={t("title")} description={t("body")} />
      {give && <div className="print:hidden">{give}</div>}
      {desk && desk.declared.length > 0 && (
        <Panel title={g("waitingTitle")} description={g("waitingBody")} className="print:hidden">
          <ul className="flex flex-col divide-y divide-neutral-200">
            {desk.declared.map((gift) => (
              <li key={gift.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0">
                  <span className="block text-body-sm font-semibold text-neutral-900">{gift.category}</span>
                  <span className="block text-caption text-neutral-600">{[formatShortDate(gift.entry_date, locale, "UTC"), OPERATOR_NAMES[gift.provider], gift.reference].join(" · ")}</span>
                  {gift.reason && <span className="block text-body-sm text-neutral-900">{gift.reason}</span>}
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-body-sm font-semibold tabular-nums">{formatMoney(Number(gift.amount), gift.currency, locale)}</span>
                  <Badge tone={gift.status === "rejected" ? "danger" : "info"}>{g(`states.${gift.status}`)}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <nav aria-label={t("yearLabel")} className="flex flex-wrap gap-2 print:hidden">
        {[thisYear - 1, thisYear].map((value) => (
          <Link key={value} href={`/me/giving?year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {value}
          </Link>
        ))}
      </nav>
      <Panel title={t("year", { year })}>
        <dl className="flex flex-wrap gap-3">
          {(statement.totals.length === 0 ? [{ currency: "USD" as const, amount: 0 }] : statement.totals).map((total) => (
            <div key={total.currency} className="rounded-lg border border-neutral-200 px-4 py-3">
              <dt className="text-caption text-neutral-600">{t("total", { currency: total.currency })}</dt>
              <dd className="font-display text-h3 font-semibold tabular-nums">{formatMoney(Number(total.amount), total.currency, locale)}</dd>
            </div>
          ))}
        </dl>
        {statement.gifts.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {statement.gifts.map((gift) => (
              <li key={gift.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <span>
                  <span className="block text-body-sm font-semibold text-neutral-900">{gift.category}</span>
                  <span className="block text-caption text-neutral-600">{formatShortDate(gift.entry_date, locale, "UTC")}</span>
                </span>
                <span className="text-right">
                  <span className="block text-body-sm font-semibold tabular-nums">{formatMoney(Number(gift.amount), gift.currency, locale)}</span>
                  {gift.receipt_number && (
                    <Link href={`/me/giving?year=${year}&receipt=${gift.id}`} className="text-caption font-semibold text-link underline underline-offset-4">
                      {t("receipt", { number: gift.receipt_number })}
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="print:hidden">
          <PrintButton label={t("printStatement")} />
        </div>
      </Panel>
      <p className="text-body-sm text-neutral-600">{t("onlyConfirmed")}</p>
    </>
  );
}

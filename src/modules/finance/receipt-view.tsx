import Image from "next/image";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatLongDate, formatMoney } from "@/lib/format";
import type { Church } from "@/lib/tenant/types";
import { fullName, type Receipt } from "./model";
import { paymentLabel } from "./payment-fields";

/** A gift receipt, laid out to print on one page. */
export async function ReceiptView({ receipt, church, locale }: { receipt: Receipt; church: Church; locale: Locale }) {
  const t = await getTranslations("finance.receipt");
  const how = await paymentLabel(receipt);
  const rows: [string, string][] = [
    [t("number"), receipt.receipt_number],
    [t("date"), formatLongDate(receipt.entry_date, locale, "UTC")],
    [t("giver"), fullName(receipt.person) + (receipt.person.member_number ? ` (${receipt.person.member_number})` : "")],
    [t("for"), receipt.category],
    [t("amount"), formatMoney(Number(receipt.amount), receipt.currency, locale)],
    ...(how ? ([[t("how"), how]] as [string, string][]) : []),
    [t("account"), receipt.account],
    [t("checkedBy"), receipt.validated_by_name ?? "—"],
  ];
  return (
    <article className="paper mx-auto flex w-full max-w-2xl flex-col gap-6 rounded-lg border border-neutral-200 bg-neutral-0 p-6 sm:p-10 print:border-0 print:p-0">
      <header className="flex items-center gap-4 border-b border-neutral-200 pb-5">
        {church.staff?.logo && <Image src={church.staff.logo} alt="" width={128} height={128} className="size-16 object-contain" />}
        <div>
          <p className="font-display text-h3 font-bold text-neutral-900">{church.name}</p>
          {church.location && <p className="text-body-sm text-neutral-600">{church.location[locale]}</p>}
        </div>
      </header>
      <div>
        <h1 className="font-display text-h2 font-bold text-neutral-900">{t("title")}</h1>
        <p className="text-body-sm text-neutral-600">{t("intro", { name: fullName(receipt.person), amount: formatMoney(Number(receipt.amount), receipt.currency, locale) })}</p>
      </div>
      <dl className="grid grid-cols-[minmax(0,10rem)_1fr] gap-x-6 gap-y-3 text-body-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-neutral-600">{label}</dt>
            <dd className="font-semibold text-neutral-900 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-neutral-200 pt-5 text-body-sm text-neutral-700">{t("thanks")}</p>
      <p className="text-caption text-neutral-500">{t("footer")}</p>
    </article>
  );
}

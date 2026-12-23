import { formatNumber } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import { OPERATOR_NAMES } from "@/modules/finance/model";
import { attendanceTotal, labelOf, moneyTotals, type Answers, type ServiceField, type ServiceTarget } from "./model";

/** A report's answers in words, with its total. */
export function AnswerList({ fields, answers, target, locale, labels }: { fields: ServiceField[]; answers: Answers; target: ServiceTarget; locale: Locale; labels: { yes: string; no: string; total: string } }) {
  const totals = moneyTotals([...(answers.lines ?? []), ...(answers.mobile ?? [])]);
  const rows: [string, string][] = [
    ...(answers.lines ?? []).map((line): [string, string] => [line.category, `${formatNumber(Number(line.amount), locale)}\u00a0${line.currency}`]),
    ...(answers.mobile ?? []).map((line): [string, string] => [`${line.category} · ${OPERATOR_NAMES[line.provider]} ${line.reference}`, `${formatNumber(Number(line.amount), locale)}\u00a0${line.currency}`]),
    ...fields
      .filter((field) => answers[field.k] !== undefined && answers[field.k] !== null)
      .map((field): [string, string] => {
        const value = answers[field.k];
        return [labelOf(field.l, locale), typeof value === "boolean" ? (value ? labels.yes : labels.no) : typeof value === "number" ? formatNumber(value, locale) : String(value)];
      }),
  ];
  const total = target === "attendance" ? formatNumber(attendanceTotal(answers), locale) : target === "offering" ? (["USD", "CDF"] as const).filter((currency) => totals[currency] > 0).map((currency) => `${formatNumber(totals[currency], locale)}\u00a0${currency}`).join(" · ") : null;
  return (
    <dl className="flex flex-col gap-1.5 text-body-sm">
      {rows.map(([label, value], index) => (
        <div key={`${label}-${index}`} className={value.length > 40 ? "flex flex-col" : "flex items-baseline justify-between gap-4"}>
          <dt className="text-neutral-600">{label}</dt>
          <dd className="font-semibold break-words text-neutral-900">{value}</dd>
        </div>
      ))}
      {total && (
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-neutral-200 pt-2 text-body font-bold text-neutral-900">
          <dt>{labels.total}</dt>
          <dd>{total}</dd>
        </div>
      )}
    </dl>
  );
}

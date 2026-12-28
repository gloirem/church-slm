"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";

const read = (text: string) => {
  const value = Number(text.replace(/[\s\u00a0\u202f%]/g, "").replace(",", ".").replace(/^[\u2212\u2013]/, "-"));
  return Number.isFinite(value) ? value : 0;
};
const field = "min-h-11 rounded-md border border-neutral-500 bg-neutral-0 px-2 text-right text-body tabular-nums";
const money = (locale: string) => new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: 2 });

/** The twelve months of a budget line and their sum, which becomes the year's amount. */
export function MonthFields({ values, names, total, locale }: { values: number[]; names: string[]; total: string; locale: string }) {
  const [months, setMonths] = useState(values.map((value) => (value ? String(Math.round(value * 100) / 100) : "")));
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {names.map((name, index) => (
          <label key={name} className="flex flex-col gap-1 text-caption font-semibold text-neutral-700 capitalize">
            {name}
            <input name={`m${index}`} inputMode="decimal" autoComplete="off" placeholder="0" value={months[index]} onChange={(event) => setMonths(months.map((value, k) => (k === index ? event.target.value : value)))} className={`${field} w-full`} />
          </label>
        ))}
      </div>
      <p className="text-right text-body-sm font-semibold tabular-nums" aria-live="polite">
        {total} {money(locale).format(Math.round(months.reduce((sum, value) => sum + read(value), 0) * 100) / 100)} USD
      </p>
    </div>
  );
}

interface CopyRow {
  name: string;
  label: string;
  note?: string;
  base: number;
  currency: string;
  /** What one unit of the amount weighs in the year's total, in dollars. */
  weight: number;
}
/** This year's lines with a change in percent for each, and next year's totals as you type. */
export function PrepareFields({ groups, fixed, labels, locale }: { groups: { title: string; none: string; side: "in" | "out"; rows: CopyRow[] }[]; fixed: { income: number; expense: number }; labels: { everywhere: string; apply: string; before: string; change: string; after: string; income: string; expense: string; balance: string; percentOf: string }; locale: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [all, setAll] = useState("");
  useEffect(() => {
    const form = box.current?.closest("form");
    const clear = () => setChanges({});
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const after = (row: CopyRow) => Math.round(row.base * (100 + read(changes[row.name] ?? ""))) / 100;
  const side = (which: "in" | "out") => groups.filter((group) => group.side === which).flatMap((group) => group.rows).reduce((sum, row) => sum + after(row) * row.weight, 0);
  const income = side("in") + fixed.income;
  const expense = side("out") + fixed.expense;
  const show = money(locale);
  return (
    <div ref={box} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-900">
          {labels.everywhere}
          <input value={all} onChange={(event) => setAll(event.target.value)} placeholder="0" inputMode="text" autoComplete="off" className={`${field} w-28`} />
        </label>
        <button type="button" className={buttonClasses("secondary")} onClick={() => setChanges(Object.fromEntries(groups.flatMap((group) => group.rows.map((row) => [row.name, all]))))}>
          {labels.apply}
        </button>
      </div>
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col gap-2">
          <h3 className="text-body font-semibold text-neutral-900">{group.title}</h3>
          {group.rows.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{group.none}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-body-sm tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-200 text-caption text-neutral-600">
                    <th />
                    <th className="px-2 py-2 text-right font-medium">{labels.before}</th>
                    <th className="px-2 py-2 text-right font-medium">{labels.change}</th>
                    <th className="py-2 pl-2 text-right font-medium">{labels.after}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => (
                    <tr key={row.name} className="border-b border-neutral-200 last:border-0">
                      <td className="py-2 pr-2 font-medium text-neutral-900">
                        {row.label}
                        {row.note && <span className="block text-caption font-normal text-neutral-600">{row.note}</span>}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">{show.format(row.base)}</td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">
                        <input name={row.name} value={changes[row.name] ?? ""} onChange={(event) => setChanges({ ...changes, [row.name]: event.target.value })} placeholder="0" autoComplete="off" aria-label={`${labels.percentOf} ${row.label}`} className={`${field} w-16`} /> %
                      </td>
                      <td className="py-2 pl-2 text-right font-semibold whitespace-nowrap">
                        {show.format(after(row))} {row.currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      <dl className="grid gap-3 sm:grid-cols-3" aria-live="polite">
        {[
          [labels.income, income],
          [labels.expense, expense],
          [labels.balance, income - expense],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-neutral-200 p-3">
            <dt className="text-caption text-neutral-600">{label}</dt>
            <dd className={`text-h3 font-semibold tabular-nums ${Number(value) < 0 ? "text-danger-ink" : "text-neutral-900"}`}>{show.format(Math.round(Number(value)))} USD</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A text ready to paste in WhatsApp. */
export function CopyText({ text, labels }: { text: string; labels: { copy: string; copied: string; manual: string } }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={buttonClasses("secondary", "self-start")}
        onClick={() => {
          if (!navigator.clipboard) return setState("manual");
          navigator.clipboard.writeText(text).then(
            () => setState("copied"),
            () => setState("manual"),
          );
        }}
      >
        {state === "copied" ? labels.copied : labels.copy}
      </button>
      {state === "manual" && (
        <label className="flex flex-col gap-1 text-body-sm text-neutral-700">
          {labels.manual}
          <textarea readOnly rows={8} value={text} onFocus={(event) => event.target.select()} className="rounded-md border border-neutral-300 bg-neutral-0 p-3 text-body" />
        </label>
      )}
    </div>
  );
}

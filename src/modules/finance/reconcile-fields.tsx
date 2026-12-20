"use client";

import { useState } from "react";

interface Entry {
  id: string;
  entry_date: string;
  direction: string;
  amount: number;
  category: string;
  note: string | null;
  payment_reference: string | null;
}

/**
 * The open entries of the account, to tick as they appear on the statement, and
 * the statement's closing balance. The difference updates as you tick.
 */
export function ReconcileFields({
  entries,
  openBalance,
  currency,
  locale,
  labels,
}: {
  entries: Entry[];
  /** Balance of the entries already ticked on earlier, checked statements. */
  openBalance: number;
  currency: string;
  locale: string;
  labels: { statement: string; statementHelper: string; tick: string; date: string; entry: string; amount: string; ticked: string; difference: string; balanced: string; all: string; none: string; nothing: string };
}) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [statement, setStatement] = useState("");
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: currency === "CDF" ? 0 : 2, maximumFractionDigits: currency === "CDF" ? 0 : 2 });
  const cleared = Math.round((openBalance + entries.filter((entry) => ticked.has(entry.id)).reduce((sum, entry) => sum + (entry.direction === "in" ? 1 : -1) * entry.amount, 0)) * 100) / 100;
  const typed = Number(statement.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".").replace(/^\u2212/, "-"));
  const known = statement.trim() !== "" && Number.isFinite(typed);
  const difference = known ? Math.round((typed - cleared) * 100) / 100 : null;
  const toggle = (id: string) => setTicked((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-900">
        {labels.statement}
        <input name="statement_balance" inputMode="decimal" required autoComplete="off" value={statement} onChange={(event) => setStatement(event.target.value)} className="min-h-11 rounded-md border border-neutral-300 bg-neutral-0 px-3 text-body font-normal tabular-nums focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:max-w-xs" />
        <span className="text-caption font-normal text-neutral-600">{labels.statementHelper}</span>
      </label>
      {entries.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{labels.nothing}</p>
      ) : (
        <>
          <div className="flex gap-4 text-body-sm">
            <button type="button" className="font-semibold text-link underline underline-offset-4" onClick={() => setTicked(new Set(entries.map((entry) => entry.id)))}>
              {labels.all}
            </button>
            <button type="button" className="font-semibold text-link underline underline-offset-4" onClick={() => setTicked(new Set())}>
              {labels.none}
            </button>
          </div>
          <div className="max-h-[28rem] overflow-auto rounded-md border border-neutral-200">
            <table className="w-full text-body-sm">
              <thead className="sticky top-0 bg-neutral-50">
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="w-12 px-3 py-2 font-medium">{labels.tick}</th>
                  <th className="px-3 py-2 font-medium">{labels.date}</th>
                  <th className="px-3 py-2 font-medium">{labels.entry}</th>
                  <th className="px-3 py-2 text-right font-medium">{labels.amount}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className={`border-b border-neutral-200 last:border-0 ${ticked.has(entry.id) ? "bg-neutral-50" : ""}`}>
                    <td className="px-3 py-2">
                      <input type="checkbox" name="entry" value={entry.id} checked={ticked.has(entry.id)} onChange={() => toggle(entry.id)} aria-label={`${entry.entry_date} ${entry.category} ${entry.amount}`} className="size-5 accent-[var(--brand-primary)]" />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-neutral-600 tabular-nums">{entry.entry_date.split("-").reverse().join("/")}</td>
                    <td className="px-3 py-2">
                      <span className="font-medium text-neutral-900">{entry.category}</span>
                      {(entry.note || entry.payment_reference) && <span className="block text-caption text-neutral-600">{[entry.payment_reference, entry.note].filter(Boolean).join(" · ")}</span>}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums ${entry.direction === "in" ? "text-success-ink" : "text-danger-ink"}`}>
                      {entry.direction === "in" ? "+" : "−"}
                      {number.format(entry.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-neutral-200 p-3">
          <dt className="text-caption text-neutral-600">{labels.ticked}</dt>
          <dd className="font-display text-h3 font-semibold tabular-nums">
            {number.format(cleared)} {currency}
          </dd>
        </div>
        <div className={`rounded-lg border p-3 ${difference === null ? "border-neutral-200" : difference === 0 ? "border-success-ink bg-success-soft" : "border-danger-ink bg-danger-soft"}`} aria-live="polite">
          <dt className="text-caption text-neutral-600">{labels.difference}</dt>
          <dd className="font-display text-h3 font-semibold tabular-nums">{difference === null ? "—" : difference === 0 ? labels.balanced : `${difference > 0 ? "+" : "−"}${number.format(Math.abs(difference))} ${currency}`}</dd>
        </div>
      </dl>
    </div>
  );
}

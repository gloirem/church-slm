"use client";

import { useEffect, useRef, useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { BANKNOTES } from "./book";

export interface CountLabels {
  account: string;
  currency: string;
  amount: string;
  open: string;
  help: string;
  /** "Number of notes of {note}". */
  note: string;
  expected?: string;
  gap?: string;
  exact?: string;
}

/**
 * An amount and its currency, with the banknotes that make it up: typing how
 * many of each note there are fills the amount. With `balances`, it also says
 * what the journal expects in the chosen box and the gap with what is counted.
 */
export function CountMoney({ id, amountName, accounts, balances, locale, labels, startOpen = false }: { id: string; amountName: string; accounts?: { id: string; name: string }[]; balances?: Record<string, { USD: number; CDF: number }>; locale: string; labels: CountLabels; startOpen?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [currency, setCurrency] = useState<"USD" | "CDF">("USD");
  const [account, setAccount] = useState(accounts?.[0]?.id ?? "");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState("");
  useEffect(() => {
    const form = box.current?.closest("form");
    const clear = () => {
      setNotes({});
      setAmount("");
      setCurrency("USD");
    };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const number = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", { minimumFractionDigits: currency === "CDF" ? 0 : 2, maximumFractionDigits: currency === "CDF" ? 0 : 2 });
  const counts = Object.fromEntries(Object.entries(notes).flatMap(([note, text]) => (/^\d+$/.test(text.trim()) && Number(text) > 0 ? [[note, Number(text)]] : [])));
  const change = (note: number, text: string) => {
    const next: Record<string, string> = { ...notes, [note]: text };
    setNotes(next);
    const sum = Object.entries(next).reduce((total, [value, count]) => total + (/^\d+$/.test(count.trim()) ? Number(value) * Number(count) : 0), 0);
    setAmount(sum > 0 ? String(sum) : "");
  };
  const typed = Number(amount.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  const expected = balances?.[account]?.[currency];
  const gap = expected !== undefined && amount.trim() !== "" && Number.isFinite(typed) ? Math.round((typed - expected) * 100) / 100 : null;
  return (
    <div ref={box} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {accounts && (
          <Select id={`${id}_account`} name="account_id" label={labels.account} value={account} onChange={(event) => setAccount(event.target.value)}>
            {accounts.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
        )}
        <Select
          id={`${id}_currency`}
          name="currency"
          label={labels.currency}
          value={currency}
          onChange={(event) => {
            setCurrency(event.target.value === "CDF" ? "CDF" : "USD");
            if (Object.keys(counts).length > 0) setAmount("");
            setNotes({});
          }}
        >
          <option>USD</option>
          <option>CDF</option>
        </Select>
      </div>
      <details open={startOpen} className="rounded-lg border border-neutral-200 px-4 py-2">
        <summary className="cursor-pointer py-1.5 text-body-sm font-semibold text-link">{labels.open}</summary>
        <p className="pb-3 text-body-sm text-neutral-600">{labels.help}</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 pb-2 sm:grid-cols-4">
          {BANKNOTES[currency].map((note) => (
            <label key={`${currency}${note}`} className="flex items-center justify-between gap-2 text-body-sm font-medium text-neutral-900 tabular-nums">
              <span className="whitespace-nowrap">{new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB").format(note)} ×</span>
              <input inputMode="numeric" placeholder="0" autoComplete="off" value={notes[note] ?? ""} onChange={(event) => change(note, event.target.value)} aria-label={labels.note.replace("{note}", String(note))} className="min-h-11 w-16 rounded-md border border-neutral-500 bg-neutral-0 px-2 text-right text-body" />
            </label>
          ))}
        </div>
      </details>
      <input type="hidden" name="bills" value={Object.keys(counts).length > 0 ? JSON.stringify(counts) : ""} />
      <Input id={`${id}_amount`} name={amountName} inputMode="decimal" label={labels.amount} required autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} />
      {expected !== undefined && labels.expected && (
        <p className="rounded-lg bg-neutral-50 p-3 text-body-sm text-neutral-900 tabular-nums" aria-live="polite">
          {labels.expected} <strong>{number.format(expected)} {currency}</strong>
          {gap !== null && (
            <span className={`block font-semibold ${gap === 0 ? "text-success-ink" : "text-danger-ink"}`}>
              {gap === 0 ? labels.exact : `${labels.gap} ${gap > 0 ? "+" : "−"}${number.format(Math.abs(gap))} ${currency}`}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

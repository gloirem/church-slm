"use client";

import { useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { importBooks, type ImportResult } from "./actions";
import { extractFinanceState, summarizeFinanceState, type ImportSummary } from "./model";

export interface ImportLabels {
  choose: string;
  chooseHelper: string;
  notFinanceFile: string;
  found: string;
  entries: string;
  accounts: string;
  projects: string;
  pledges: string;
  recurring: string;
  budgetYears: string;
  period: string;
  start: string;
  working: string;
  done: string;
  added: string;
  nothingNew: string;
  errors: Record<Exclude<ImportResult, { ok: true }>["error"], string>;
}

/** The file is read in the browser, summarised for a last look, then sent once. */
export function ImportForm({ labels }: { labels: ImportLabels }) {
  const [text, setText] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    setResult(null);
    setProblem(null);
    setSummary(null);
    setText(null);
    if (!file) return;
    const content = await file.text();
    const state = extractFinanceState(content);
    if (!state) return setProblem(labels.notFinanceFile);
    setSummary(summarizeFinanceState(state));
    // Only the data is sent, not the whole page around it.
    setText(JSON.stringify(state));
  }

  const rows: [string, number][] = summary
    ? [[labels.entries, summary.entries], [labels.accounts, summary.accounts], [labels.projects, summary.projects], [labels.pledges, summary.pledges], [labels.recurring, summary.recurring], [labels.budgetYears, summary.budgetYears]]
    : [];
  const added = result?.ok ? Object.entries(result.added).filter(([key, value]) => key !== "entries_in_file" && value > 0) : [];

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-body-sm font-semibold text-neutral-900" htmlFor="finance-file">
        {labels.choose}
        <input id="finance-file" type="file" accept=".html,.htm,.json,text/html,application/json" onChange={(event) => void onFile(event.target.files?.[0])} className="rounded-md border border-neutral-200 bg-neutral-0 p-2 text-body font-normal" />
        <span className="font-normal text-neutral-600">{labels.chooseHelper}</span>
      </label>
      {problem && (
        <p role="alert" className="rounded-md bg-danger-soft p-3 text-body-sm text-danger-ink">
          {problem}
        </p>
      )}
      {summary && (
        <div className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4">
          <p className="text-body-sm font-semibold text-neutral-900">{labels.found}</p>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-body-sm sm:grid-cols-3">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-neutral-600">{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {summary.from && summary.to && (
            <p className="text-body-sm text-neutral-600">
              {labels.period} {summary.from} → {summary.to}
            </p>
          )}
          <button
            type="button"
            disabled={pending || !text}
            className={buttonClasses("primary", "self-start")}
            onClick={() => startTransition(async () => setResult(text ? await importBooks(text) : null))}
          >
            {pending ? labels.working : labels.start}
          </button>
        </div>
      )}
      <div aria-live="polite">
        {result?.ok === true && (
          <p className="rounded-md bg-success-soft p-3 text-body-sm text-success-ink">
            {labels.done} {added.length > 0 ? `${labels.added} ${added.map(([key, value]) => `${value} ${key}`).join(", ")}.` : labels.nothingNew}
          </p>
        )}
        {result?.ok === false && (
          <p role="alert" className="rounded-md bg-danger-soft p-3 text-body-sm text-danger-ink">
            {labels.errors[result.error]}
          </p>
        )}
      </div>
    </div>
  );
}

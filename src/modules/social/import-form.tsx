"use client";

import { useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { importSocial, type SocialImportResult } from "./actions";
import { extractSocialState, importPayload, summarizeSocialState } from "./model";

export interface SocialImportLabels {
  choose: string;
  chooseHelper: string;
  notSocialFile: string;
  found: string;
  years: string;
  recurring: string;
  partners: string;
  peopleKept: string;
  start: string;
  working: string;
  done: string;
  errors: Record<Exclude<SocialImportResult, { ok: true }>["error"], string>;
}

/** The tool's file is read in the browser; only its settings, budgets and partners are sent. */
export function SocialImportForm({ labels }: { labels: SocialImportLabels }) {
  const [payload, setPayload] = useState<string | null>(null);
  const [summary, setSummary] = useState<ReturnType<typeof summarizeSocialState> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<SocialImportResult | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    setResult(null);
    setProblem(null);
    setSummary(null);
    setPayload(null);
    if (!file) return;
    const state = extractSocialState(await file.text());
    if (!state) return setProblem(labels.notSocialFile);
    setSummary(summarizeSocialState(state));
    setPayload(JSON.stringify(importPayload(state)));
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-body-sm font-semibold text-neutral-900" htmlFor="social-file">
        {labels.choose}
        <input id="social-file" type="file" accept=".html,.htm,.json,text/html,application/json" onChange={(event) => void onFile(event.target.files?.[0])} className="rounded-md border border-neutral-200 bg-neutral-0 p-2 text-body font-normal" />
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
            <div className="flex justify-between gap-3"><dt className="text-neutral-600">{labels.years}</dt><dd className="font-semibold tabular-nums">{summary.years.join(", ") || "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-neutral-600">{labels.recurring}</dt><dd className="font-semibold tabular-nums">{summary.recurring}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-neutral-600">{labels.partners}</dt><dd className="font-semibold tabular-nums">{summary.partners}</dd></div>
          </dl>
          {(summary.people > 0 || summary.cases > 0) && <p className="text-body-sm text-neutral-700">{labels.peopleKept}</p>}
          <button type="button" disabled={pending || !payload} className={buttonClasses("primary", "self-start")} onClick={() => startTransition(async () => setResult(payload ? await importSocial(payload) : null))}>
            {pending ? labels.working : labels.start}
          </button>
        </div>
      )}
      <div aria-live="polite">
        {result?.ok === true && <p className="rounded-md bg-success-soft p-3 text-body-sm text-success-ink">{labels.done}</p>}
        {result?.ok === false && (
          <p role="alert" className="rounded-md bg-danger-soft p-3 text-body-sm text-danger-ink">
            {labels.errors[result.error]}
          </p>
        )}
      </div>
    </div>
  );
}

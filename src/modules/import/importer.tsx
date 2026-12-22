"use client";

import { useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { applyV75, stageV75, type ApplyStep } from "./actions";
import { countCollections, decryptSnapshot, extractSnapshot, toBatches, V75_APPLIED, V75_NOT_USED, V75Error, type V75Data, type V75Image } from "./v75";

export type ImporterLabels = Record<string, string> & { collections: Record<string, string>; steps: Record<string, string>; errors: Record<string, string> };

/** "{count} records" with the values filled in. */
const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

type Phase = "choose" | "opened" | "sending" | "done";

/**
 * The 7.5 copy is read and unlocked here, in the browser. Nothing leaves the
 * page until the user presses Import; the password never leaves it.
 */
export function V75Importer({ labels, locale }: { labels: ImporterLabels; locale: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [data, setData] = useState<V75Data | null>(null);
  const [phase, setPhase] = useState<Phase>("choose");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [steps, setSteps] = useState<ApplyStep[]>([]);
  const [images, setImages] = useState<V75Image[]>([]);
  const [pending, startTransition] = useTransition();
  const number = new Intl.NumberFormat(locale);

  const open = () =>
    startTransition(async () => {
      setError(null);
      if (!file) return;
      try {
        const snapshot = extractSnapshot(await file.text());
        const opened = await decryptSnapshot(snapshot, password);
        setPassword("");
        setData(opened);
        setPhase("opened");
      } catch (caught) {
        setError(labels.errors[caught instanceof V75Error ? caught.reason : "unreadable"]);
      }
    });

  const send = () =>
    startTransition(async () => {
      if (!data) return;
      setError(null);
      setPhase("sending");
      const taken: V75Image[] = [];
      const batches = toBatches(data, taken);
      setImages(taken);
      setProgress({ done: 0, total: batches.length + 1 });
      for (const [index, batch] of batches.entries()) {
        const result = await stageV75(batch.collection, batch.rows, data.date);
        if (!result.ok) {
          setError(labels.errors[result.error] ?? labels.errors.failed);
          setPhase("opened");
          return;
        }
        setProgress({ done: index + 1, total: batches.length + 1 });
      }
      const applied = await applyV75();
      if (!applied.ok) {
        setError(labels.errors[applied.error] ?? labels.errors.failed);
        setPhase("opened");
        return;
      }
      setSteps(applied.steps);
      setProgress({ done: batches.length + 1, total: batches.length + 1 });
      setPhase("done");
    });

  const counts = data ? countCollections(data) : [];
  const total = counts.reduce((sum, entry) => sum + entry.count, 0);
  const missingInterviews = data && !data.collections.consultations?.length;

  return (
    <div className="flex flex-col gap-6">
      {phase === "choose" && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            open();
          }}
        >
          <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-800">
            {labels.file}
            <input
              type="file"
              accept=".html,text/html"
              required
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="rounded-xl border border-neutral-300 bg-neutral-0 p-3 text-body-sm font-normal file:mr-3 file:rounded-full file:border-0 file:bg-neutral-100 file:px-4 file:py-2 file:font-semibold"
            />
            <span className="font-normal text-neutral-600">{labels.fileHelp}</span>
          </label>
          <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-800">
            {labels.password}
            <input
              type="password"
              required
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="rounded-xl border border-neutral-300 bg-neutral-0 p-3 text-body font-normal"
            />
            <span className="font-normal text-neutral-600">{labels.passwordHelp}</span>
          </label>
          <div>
            <button type="submit" disabled={pending || !file || !password} aria-busy={pending || undefined} className={buttonClasses("primary")}>
              <Icon name="eye" className="size-4" />
              {pending ? labels.opening : labels.open}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft p-4 text-body-sm font-medium text-danger-ink">
          {error}
        </p>
      )}

      {data && phase !== "choose" && (
        <section className="flex flex-col gap-4">
          <p className="text-body font-semibold text-neutral-900">{fill(labels.opened, { date: data.date, total: number.format(total) })}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-body-sm">
              <thead>
                <tr className="border-b border-neutral-300 text-neutral-600">
                  <th scope="col" className="py-2 pr-3 font-medium">{labels.what}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">{labels.count}</th>
                  <th scope="col" className="py-2 font-medium">{labels.where}</th>
                </tr>
              </thead>
              <tbody>
                {counts.map((entry) => (
                  <tr key={entry.collection} className="border-b border-neutral-200">
                    <th scope="row" className="py-2 pr-3 font-medium text-neutral-900">{labels.collections[entry.collection] ?? entry.collection}</th>
                    <td className="py-2 pr-3 text-right tabular-nums">{number.format(entry.count)}</td>
                    <td className="py-2 text-neutral-700">{(V75_APPLIED as readonly string[]).includes(entry.collection) ? labels.filled : (V75_NOT_USED as readonly string[]).includes(entry.collection) ? labels.notUsed : labels.kept}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {missingInterviews && <p className="rounded-xl bg-warning-soft p-4 text-body-sm text-warning-ink">{labels.noInterviews}</p>}
          <p className="text-body-sm text-neutral-600">{labels.commentsNote}</p>
          {phase === "opened" && (
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={send} disabled={pending} aria-busy={pending || undefined} className={buttonClasses("primary")}>
                <Icon name="check" className="size-4" />
                {labels.import}
              </button>
              <button
                type="button"
                onClick={() => {
                  setData(null);
                  setPhase("choose");
                }}
                className={buttonClasses("secondary")}
              >
                {labels.otherFile}
              </button>
            </div>
          )}
        </section>
      )}

      {phase === "sending" && (
        <div className="flex flex-col gap-2" role="status" aria-live="polite">
          <p className="text-body-sm font-semibold text-neutral-800">{fill(labels.sending, { done: progress.done, total: progress.total })}</p>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
            <div className="h-full rounded-full transition-all" style={{ width: `${progress.total ? (progress.done * 100) / progress.total : 0}%`, background: "var(--button-fill)" }} />
          </div>
        </div>
      )}

      {phase === "done" && (
        <section className="flex flex-col gap-3" role="status">
          <p className="text-body font-semibold text-success-ink">{labels.done}</p>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {steps.map((step) => (
              <li key={step.step} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium text-neutral-900">{labels.steps[step.step] ?? step.step}</span>
                <span className="text-neutral-700">{fill(labels.stepResult, { created: step.created, updated: step.updated, skipped: step.skipped })}</span>
              </li>
            ))}
          </ul>
          {data && (
            <p className="text-body-sm text-neutral-700">
              {fill(labels.check, { inCopy: number.format(data.collections.membres?.length ?? 0), inChurch: number.format(steps.find((step) => step.step === "membres")?.created ?? 0) })}
            </p>
          )}
          {images.length > 0 && <p className="text-body-sm text-neutral-600">{fill(labels.images, { count: images.length })}</p>}
        </section>
      )}
    </div>
  );
}

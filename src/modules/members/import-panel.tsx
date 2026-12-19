"use client";

import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { importMembers, type ImportLine, type ImportResult } from "./lifecycle-actions";
import type { BranchOption } from "./model";

export interface ImportPanelLabels {
  branch: string;
  file: string;
  fileHelper: string;
  paste: string;
  pasteHelper: string;
  check: string;
  checking: string;
  confirm: string;
  importing: string;
  checked: string;
  done: string;
  nothingReady: string;
  unknownColumns: string;
  line: string;
  person: string;
  result: string;
  outcomes: Record<ImportLine["outcome"], string>;
  details: Record<string, string>;
  problems: Record<string, string>;
  errors: Record<string, string>;
}

const TONE = { ready: "info", created: "success", duplicate: "warning", error: "danger" } as const;

/**
 * Two steps, both answered by the server: "check" changes nothing and shows
 * what would happen to each line; "import" then registers the lines that are
 * ready. Duplicates and errors are never imported.
 */
export function ImportPanel({ branches, labels }: { branches: BranchOption[]; labels: ImportPanelLabels }) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, startTransition] = useTransition();
  const [result, setResult] = useState<ImportResult | null>(null);

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const target = form.current?.elements.namedItem("csv");
    if (!file || !(target instanceof HTMLTextAreaElement)) return;
    void file.text().then((text) => {
      target.value = text;
      setResult(null);
    });
  }

  function run(confirm: boolean) {
    if (!form.current) return;
    const formData = new FormData(form.current);
    formData.delete("file");
    startTransition(async () => {
      try {
        setResult(await importMembers(confirm, formData));
      } catch {
        setResult({ ok: false, error: "failed" });
      }
    });
  }

  const ready = result?.ok ? result.lines.filter((line) => line.outcome === "ready").length : 0;
  const count = (outcome: ImportLine["outcome"]) => (result?.ok ? result.lines.filter((line) => line.outcome === outcome).length : 0);

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        run(false);
      }}
      className="flex flex-col gap-5"
    >
      <Select id="branch_id" name="branch_id" label={labels.branch} defaultValue={branches[0]?.id ?? ""} required>
        {branches.map((branch) => (
          <option key={branch.id} value={branch.id}>
            {branch.name}
          </option>
        ))}
      </Select>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="file" className="text-body-sm font-semibold text-neutral-900">
          {labels.file}
        </label>
        <input id="file" name="file" type="file" accept=".csv,text/csv,text/plain" onChange={onFile} className="block min-h-11 w-full text-body" />
        <p className="text-body-sm text-neutral-600">{labels.fileHelper}</p>
      </div>
      <Textarea id="csv" name="csv" rows={6} label={labels.paste} helper={labels.pasteHelper} onChange={() => setResult(null)} spellCheck={false} />

      {result && !result.ok && (
        <Notice tone="error">{("problem" in result && result.problem && labels.problems[result.problem]) || labels.errors[result.error] || labels.errors.failed}</Notice>
      )}
      {result?.ok && (
        <div className="flex flex-col gap-4">
          <Notice tone={result.checkedOnly ? "info" : "success"} title={result.checkedOnly ? labels.checked : labels.done}>
            {(["ready", "created", "duplicate", "error"] as const)
              .filter((outcome) => count(outcome) > 0)
              .map((outcome) => `${count(outcome)} · ${labels.outcomes[outcome]}`)
              .join(" — ")}
          </Notice>
          {result.unknownColumns.length > 0 && (
            <Notice tone="pending">
              {labels.unknownColumns} {result.unknownColumns.join(", ")}
            </Notice>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-96 text-left text-body-sm">
              <thead>
                <tr className="border-b border-neutral-300 text-neutral-600">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {labels.line}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {labels.person}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {labels.result}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.lines.map((line) => (
                  <tr key={line.line} className="border-b border-neutral-200 align-top">
                    <td className="py-2 pr-3 tabular-nums">{line.line}</td>
                    <td className="py-2 pr-3 font-medium text-neutral-900">{line.name || "—"}</td>
                    <td className="py-2">
                      <Badge tone={TONE[line.outcome]}>{labels.outcomes[line.outcome]}</Badge>
                      {(line.memberNumber || line.detail) && (
                        <span className="ml-2 text-neutral-600">
                          {line.memberNumber ?? labels.details[line.detail ?? ""] ?? (line.outcome === "error" ? labels.details.other : line.detail)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.checkedOnly && ready === 0 && <p className="text-body-sm text-neutral-600">{labels.nothingReady}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={result?.ok && result.checkedOnly && ready > 0 ? "secondary" : "primary"} loading={busy}>
          {busy ? labels.checking : labels.check}
        </Button>
        {result?.ok && result.checkedOnly && ready > 0 && (
          <Button type="button" onClick={() => run(true)} disabled={busy}>
            {busy ? labels.importing : labels.confirm.replace("{count}", String(ready))}
          </Button>
        )}
      </div>
    </form>
  );
}

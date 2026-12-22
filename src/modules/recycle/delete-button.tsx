"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { deleteRecord, previewDelete } from "./actions";
import { inWords, type RecycleKind, type RecyclePreview } from "./model";

export interface DeleteLabels {
  open: string;
  checking: string;
  title: string;
  body: string;
  attached: string;
  linksKept: string;
  blocked: string;
  blockedHelp: string;
  reason: string;
  confirm: string;
  cancel: string;
  words: Record<string, string>;
  refusals: Record<string, string>;
  errors: Record<string, string>;
}

/** "Supprimer": first says what would leave or what holds the record back, then asks. */
export function DeleteButton({ kind, id, redirectTo, labels }: { kind: RecycleKind; id: string; redirectTo?: string; labels: DeleteLabels }) {
  const router = useRouter();
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [preview, setPreview] = useState<RecyclePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  function open() {
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await previewDelete(kind, id);
        if (outcome.ok) setPreview(outcome.preview);
        else setError(outcome.error);
      } catch {
        setError("failed");
      }
    });
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await deleteRecord(kind, id, reason);
        if (!outcome.ok) setError(outcome.error);
        else if (redirectTo) router.replace(localizePath(locale, redirectTo));
        else setPreview(null);
      } catch {
        setError("failed");
      }
    });
  }

  const list = (counts: Record<string, number>) => inWords(counts).map((row) => `${labels.words[row.word] ?? labels.words.other} (${row.count})`).join(", ");
  const blocked = preview !== null && (preview.refusal !== null || Object.keys(preview.blockers).length > 0);

  return (
    <div className="flex flex-col gap-3 print:hidden">
      {error && <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>}
      {!preview ? (
        <Button type="button" variant="ghost" loading={busy} onClick={open} className="self-start text-danger">
          {busy ? labels.checking : labels.open}
        </Button>
      ) : (
        <div role="group" aria-label={labels.title.replace("{name}", preview.label)} className="flex w-full max-w-xl flex-col gap-3 rounded-lg border border-neutral-200 p-4">
          <p className="text-body font-semibold text-neutral-900 [overflow-wrap:anywhere]">{labels.title.replace("{name}", preview.label)}</p>
          {blocked ? (
            <>
              <p className="text-body-sm text-neutral-700">
                {preview.refusal ? (labels.refusals[preview.refusal] ?? labels.blockedHelp) : `${labels.blocked.replace("{list}", list(preview.blockers))} ${labels.blockedHelp}`}
              </p>
              <Button type="button" variant="secondary" onClick={() => setPreview(null)} className="self-start">
                {labels.cancel}
              </Button>
            </>
          ) : (
            <>
              <p className="text-body-sm text-neutral-700">{labels.body}</p>
              {Object.keys(preview.attached).length > 0 && <p className="text-body-sm text-neutral-700">{labels.attached.replace("{list}", list(preview.attached))}</p>}
              {preview.links > 0 && <p className="text-body-sm text-neutral-700">{labels.linksKept.replace("{count}", String(preview.links))}</p>}
              <Input id={`delete_reason_${id}`} label={labels.reason} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} autoComplete="off" />
              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="danger" loading={busy} onClick={remove}>
                  {labels.confirm}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setPreview(null)} disabled={busy}>
                  {labels.cancel}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

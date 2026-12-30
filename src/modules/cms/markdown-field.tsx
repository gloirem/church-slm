"use client";

import { useRef, useState, useTransition } from "react";
import { cn } from "@/components/ui/cn";
import { previewMarkdown } from "./actions";

export interface MarkdownLabels {
  write: string;
  preview: string;
  help: string;
  empty: string;
  loading: string;
  failed: string;
}

/**
 * Markdown textarea with a preview rendered by the server, through the same
 * sanitising code as the public site: what the editor sees is what visitors get.
 */
export function MarkdownField({
  id,
  name,
  label,
  defaultValue,
  maxLength,
  readOnly,
  labels,
}: {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  maxLength: number;
  readOnly: boolean;
  labels: MarkdownLabels;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const showPreview = html !== null || pending || failed;

  function preview() {
    setFailed(false);
    startTransition(async () => {
      try {
        setHtml(await previewMarkdown(textarea.current?.value ?? ""));
      } catch {
        setFailed(true);
      }
    });
  }

  const tab = "chosen flex min-h-9 items-center rounded-sm px-3 text-body-sm font-semibold aria-pressed:bg-neutral-0 aria-pressed:text-neutral-900 aria-pressed:shadow-elev-1";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor={id} className="text-body-sm font-semibold text-neutral-900">
          {label}
        </label>
        <div className="flex gap-1 rounded-md bg-neutral-100 p-1 text-neutral-600">
          <button
            type="button"
            aria-pressed={!showPreview}
            onClick={() => {
              setHtml(null);
              setFailed(false);
            }}
            className={tab}
          >
            {labels.write}
          </button>
          <button type="button" aria-pressed={showPreview} onClick={preview} className={tab}>
            {labels.preview}
          </button>
        </div>
      </div>
      <textarea
        ref={textarea}
        id={id}
        name={name}
        rows={14}
        defaultValue={defaultValue}
        maxLength={maxLength}
        readOnly={readOnly}
        aria-describedby={`${id}-help`}
        hidden={showPreview}
        className="block w-full rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 font-mono text-body-sm leading-6 text-neutral-900 read-only:bg-neutral-100"
      />
      {showPreview && (
        <div
          aria-live="polite"
          className={cn("min-h-40 rounded-md border border-neutral-200 bg-neutral-0 px-4 py-4", pending && "opacity-60")}
        >
          {failed ? (
            <p className="text-body-sm font-medium text-danger">{labels.failed}</p>
          ) : html === null ? (
            <p className="text-body-sm text-neutral-600">{labels.loading}</p>
          ) : html === "" ? (
            <p className="text-body-sm text-neutral-600">{labels.empty}</p>
          ) : (
            <div className="prose-church" dangerouslySetInnerHTML={{ __html: html }} />
          )}
        </div>
      )}
      <p id={`${id}-help`} className="text-body-sm text-neutral-600">
        {labels.help}
      </p>
    </div>
  );
}

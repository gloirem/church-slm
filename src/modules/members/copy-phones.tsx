"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { phonesOf } from "./people-actions";

/** Copies the numbers of the list. When the phone refuses to copy by itself, the numbers are shown to copy by hand. */
export function CopyPhones({ query, unsure, labels }: { query: string; unsure: boolean; labels: { copy: string; working: string; copied: string; byHand: string; failed: string } }) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");
  const [copied, setCopied] = useState<number | null>(null);
  const [numbers, setNumbers] = useState<string | null>(null);
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        loading={state === "working"}
        onClick={async () => {
          setState("working");
          setCopied(null);
          setNumbers(null);
          const list = await phonesOf(query, unsure).catch(() => null);
          setState(list ? "idle" : "failed");
          if (!list) return;
          try {
            await navigator.clipboard.writeText(list.join("\n"));
            setCopied(list.length);
          } catch {
            setNumbers(list.join("\n"));
          }
        }}
      >
        {state === "working" ? labels.working : labels.copy}
      </Button>
      <span role="status" className="text-body-sm text-neutral-700 empty:hidden">
        {state === "failed" ? labels.failed : copied !== null ? labels.copied.replace("{count}", String(copied)) : ""}
      </span>
      {numbers !== null && (
        <label className="flex w-full flex-col gap-1 text-body-sm font-medium text-neutral-900">
          {labels.byHand}
          <textarea readOnly rows={6} value={numbers} onFocus={(event) => event.currentTarget.select()} className="rounded-lg border border-neutral-300 bg-neutral-0 p-3 text-body text-neutral-900" />
        </label>
      )}
    </>
  );
}

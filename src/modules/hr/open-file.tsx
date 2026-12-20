"use client";

import { useState } from "react";
import { openDocument } from "./actions";

/** Opens a private HR file through a two-minute link that the server gives only to those allowed to read it. */
export function OpenFile({ documentId, label, failedLabel }: { documentId: string; label: string; failedLabel: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const result = await openDocument(documentId);
          if (result.ok) {
            window.open(result.url, "_blank", "noopener,noreferrer");
            setState("idle");
          } else setState("failed");
        }}
        className="text-body-sm font-medium text-primary-700 underline-offset-2 hover:underline disabled:opacity-60"
      >
        {label}
      </button>
      {state === "failed" && <span className="text-caption text-danger-ink">{failedLabel}</span>}
    </span>
  );
}

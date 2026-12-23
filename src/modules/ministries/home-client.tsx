"use client";

import { useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { downloadDocument } from "@/modules/couples/download";

/** Copies every telephone number of the team, to make a WhatsApp group. */
export function CopyNumbers({ numbers, label, done, failed }: { numbers: string[]; label: string; done: string; failed: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      className={buttonClasses("secondary", "min-h-10 px-3 py-1 text-body-sm")}
      onClick={() => navigator.clipboard.writeText(numbers.join(", ")).then(() => setState("done"), () => setState("failed"))}
    >
      <span aria-live="polite">{state === "done" ? done : state === "failed" ? failed : label}</span>
    </button>
  );
}

export function DocumentButton({ id, label, busy, failed }: { id: string; label: string; busy: string; failed: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <button
      type="button"
      disabled={state === "busy"}
      className={buttonClasses("secondary", "min-h-10 shrink-0 px-3 py-1 text-body-sm")}
      onClick={async () => {
        setState("busy");
        setState((await downloadDocument(id)) ? "idle" : "failed");
      }}
    >
      <span aria-live="polite">{state === "busy" ? busy : state === "failed" ? failed : label}</span>
    </button>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import type { Json } from "@/services/supabase/types";
import { readCoupleCourse, saveCouple, saveCoupleConfig, saveCoupleLesson, setCoupleCourse } from "./actions";
import { downloadDocument } from "./download";

async function logoData(source: unknown): Promise<string | null> {
  if (typeof source !== "string") return null;
  try {
    const blob = await (await fetch(source)).blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Mounts the department's own tool (tool.js) and gives it the server to talk to. */
export function CouplesTool({ ministryId, init, labels }: { ministryId: string; init: Record<string, unknown>; labels: { loading: string; saving: string; failed: string } }) {
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef(0);
  const first = useRef(init);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let unmount: (() => void) | undefined;
    let gone = false;
    // Leaving with a save on its way would lose it.
    const guard = (event: BeforeUnloadEvent) => {
      if (pending.current > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", guard);
    // The sheets are saved as separate files: the logo travels inside them.
    Promise.all([import("./tool"), logoData(first.current.logo)]).then(
      ([{ mountTool }, logo]) => {
        if (gone || !root.current) return;
        unmount = mountTool(root.current, { ...first.current, logo }, {
          couple: (data, version) => saveCouple(ministryId, data as unknown as Json, version),
          config: (data) => saveCoupleConfig(ministryId, data as Json),
          lesson: (id, data) => saveCoupleLesson(ministryId, id, data as Json),
          course: (no) => readCoupleCourse(ministryId, no),
          setCourse: (no, side, open, person) => setCoupleCourse(ministryId, no, side, open, person),
          document: downloadDocument,
          saving: (on) => {
            pending.current = Math.max(0, pending.current + (on ? 1 : -1));
            setSaving(pending.current > 0);
          },
          reload: () => window.location.reload(),
        });
        setState("ready");
      },
      () => setState("failed"),
    );
    return () => {
      gone = true;
      window.removeEventListener("beforeunload", guard);
      unmount?.();
    };
  }, [ministryId]);

  return (
    <div className="min-w-0">
      {state !== "ready" && <p role="status" className="text-body-sm text-neutral-600">{state === "loading" ? labels.loading : labels.failed}</p>}
      <p role="status" className="h-5 text-caption text-neutral-600">{saving ? labels.saving : ""}</p>
      <div ref={root} />
    </div>
  );
}

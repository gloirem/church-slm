"use client";

import { type ReactNode, useState } from "react";
import { cn } from "@/components/ui/cn";

export interface DeskPart { key: string; label: string; count?: number; body: ReactNode }

/**
 * One person on one screen. On a computer: the file, the new note, and the rest behind tabs, side by side;
 * a column longer than the screen scrolls by itself. On a phone: one part at a time, never a long page.
 */
export function PersonDesk({ file, write, parts }: { file: ReactNode; write: ReactNode; parts: DeskPart[] }) {
  const [chosen, setChosen] = useState("write");
  const beside = parts.some((part) => part.key === chosen) ? chosen : parts[0].key;
  const pill = (key: string, label: string, count: number | undefined, on: boolean, className?: string) => (
    <button key={key} type="button" aria-pressed={on} onClick={() => setChosen(key)} className={cn("flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-neutral-300 bg-neutral-0 px-3.5 text-body-sm font-bold text-neutral-800", className)}>
      {label}{count ? <span className="font-semibold opacity-70">{count}</span> : null}
    </button>
  );
  const column = "flex min-w-0 flex-col gap-2.5 rounded-2xl border border-neutral-200 bg-neutral-0 p-4 xl:max-h-[calc(100dvh-12.25rem)] xl:min-h-0 xl:overflow-y-auto";
  return (
    <>
      <div role="group" aria-label="Parties de la page" className="flex flex-wrap gap-1.5 xl:hidden print:hidden">
        {pill("write", "Écrire", undefined, chosen === "write")}
        {pill("file", "Fiche", undefined, chosen === "file")}
        {parts.map((part) => pill(part.key, part.label, part.count, chosen === part.key))}
      </div>
      <div className="person-desk grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.05fr)]">
        <section aria-label="Fiche de la personne" className={cn(column, chosen !== "file" && "max-xl:hidden")}>{file}</section>
        <section id="note" aria-label="Écrire une note" className={cn(column, chosen !== "write" && "max-xl:hidden")}>{write}</section>
        <section aria-label="Suivi de la personne" className={cn(column, !parts.some((part) => part.key === chosen) && "max-xl:hidden")}>
          <div role="group" aria-label="Suivi de la personne" className="hidden flex-wrap gap-1.5 xl:flex print:hidden">
            {parts.map((part) => pill(part.key, part.label, part.count, beside === part.key, "px-3"))}
          </div>
          {parts.map((part) => <div key={part.key} hidden={part.key !== beside} className={part.key === beside ? "flex flex-col gap-3" : undefined}>{part.body}</div>)}
        </section>
      </div>
    </>
  );
}

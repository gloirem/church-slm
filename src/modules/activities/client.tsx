"use client";

import { useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

export interface SpeakerDraft { name: string; from_on: string; to_on: string; topic: string; contact: string }
const BLANK: SpeakerDraft = { name: "", from_on: "", to_on: "", topic: "", contact: "" };

/** Speakers of an activity, one block each, as many as needed. */
export function SpeakerRows({ initial, labels }: { initial: SpeakerDraft[]; labels: Record<"name" | "from" | "to" | "topic" | "contact" | "add" | "remove", string> }) {
  const [rows, setRows] = useState(() => (initial.length > 0 ? initial : [BLANK]).map((draft, key) => ({ key, draft })));
  return (
    <div className="flex flex-col gap-4">
      {rows.map(({ key, draft }, index) => (
        <div key={key} className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4">
          <Input id={`sp${index}_name_${key}`} name={`sp${index}_name`} label={labels.name} defaultValue={draft.name} maxLength={160} autoComplete="off" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input id={`sp${index}_from_${key}`} name={`sp${index}_from`} type="date" label={labels.from} defaultValue={draft.from_on} />
            <Input id={`sp${index}_to_${key}`} name={`sp${index}_to`} type="date" label={labels.to} defaultValue={draft.to_on} />
            <Input id={`sp${index}_topic_${key}`} name={`sp${index}_topic`} label={labels.topic} defaultValue={draft.topic} maxLength={200} autoComplete="off" />
            <Input id={`sp${index}_contact_${key}`} name={`sp${index}_contact`} label={labels.contact} defaultValue={draft.contact} maxLength={120} autoComplete="off" />
          </div>
          <button type="button" className="self-start py-1 text-body-sm font-semibold text-link" onClick={() => setRows((all) => all.filter((row) => row.key !== key))}>
            {labels.remove}
          </button>
        </div>
      ))}
      <button type="button" className={buttonClasses("secondary", "self-start")} onClick={() => setRows((all) => (all.length >= 40 ? all : [...all, { key: Math.max(-1, ...all.map((row) => row.key)) + 1, draft: BLANK }]))}>
        {labels.add}
      </button>
    </div>
  );
}

/** Saves the calendar as a file that the phone's or the computer's own calendar opens. */
export function CalendarDownload({ label, name, content }: { label: string; name: string; content: string }) {
  function save() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
    link.download = name;
    document.body.append(link);
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
      link.remove();
    }, 2000);
  }
  return (
    <button type="button" onClick={save} className={buttonClasses("secondary", "print:hidden")}>
      {label}
    </button>
  );
}

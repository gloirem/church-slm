"use client";

import { useRef, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { agendaText, type AgendaLine } from "./model";

type Labels = Record<"title" | "body" | "period" | "week" | "weeks" | "busyOnly" | "preview" | "whatsapp" | "copy" | "copied" | "heading" | "busy" | "none" | "allDay", string>;

/** The agenda as a message, for someone without a login: the pastor reads it first, then sends it. */
export function SendAgenda({ entries, locale, timeZone, today, labels }: { entries: AgendaLine[]; locale: string; timeZone: string; today: string; labels: Labels }) {
  const [days, setDays] = useState(7);
  const [busyOnly, setBusyOnly] = useState(false);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const to = new Date(Date.parse(`${today}T00:00:00Z`) + (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const text = agendaText(entries, { title: labels.heading, busy: labels.busy, none: labels.none, allDay: labels.allDay, locale, timeZone, busyOnly, from: today, to });
  return (
    <details className="rounded-md border border-neutral-200 p-4">
      <summary className="cursor-pointer text-body font-semibold text-neutral-900">{labels.title}</summary>
      <div className="mt-4 flex flex-col gap-4">
        <p className="text-body-sm text-neutral-600">{labels.body}</p>
        <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <legend className="sr-only">{labels.period}</legend>
          {([[7, labels.week], [21, labels.weeks]] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-11 items-center gap-2 text-body text-neutral-900"><input type="radio" name="send_days" className="size-5" checked={days === value} onChange={() => setDays(value)} />{label}</label>
          ))}
          <label className="flex min-h-11 items-center gap-2 text-body text-neutral-900"><input type="checkbox" className="size-5" checked={busyOnly} onChange={(event) => setBusyOnly(event.target.checked)} />{labels.busyOnly}</label>
        </fieldset>
        <label className="flex flex-col gap-1.5 text-body-sm font-semibold text-neutral-900">
          {labels.preview}
          <textarea ref={field} readOnly rows={8} value={text} className="rounded-md border border-neutral-300 bg-neutral-50 p-3 text-body-sm font-normal text-neutral-900" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className={buttonClasses("secondary")}>{labels.whatsapp}</a>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setCopied(false);
              navigator.clipboard?.writeText(text).then(() => setCopied(true), () => field.current?.select());
            }}
          >
            {labels.copy}
          </Button>
          <span role="status" className="text-body-sm text-neutral-700">{copied ? labels.copied : ""}</span>
        </div>
      </div>
    </details>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { readPoster } from "./poster-actions";
import type { PosterReading } from "./poster-reading";

export interface PosterLabels {
  legend: string;
  help: string;
  pick: string;
  change: string;
  remove: string;
  none: string;
  preparing: string;
  tooBig: string;
  fill: string;
  reading: string;
  filled: string;
  noKey: string;
  failed: string;
  optional: string;
  theme: string;
  speakers: string;
  speakersHelp: string;
  verse: string;
  verseRef: string;
  schedule: string;
  scheduleHelp: string;
  invitation: string;
  invitationHelp: string;
}

export interface PosterValues {
  poster?: string | null;
  theme?: string | null;
  speakers?: string | null;
  verse?: string | null;
  verse_ref?: string | null;
  schedule?: string | null;
  invitation?: string | null;
}

const MAX_SIDE = 1100;
const MAX_LENGTH = 560_000;

/** Shrinks a picture to a JPEG small enough to keep with the event (as SLM App 7.5 did). */
async function shrink(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.86, 0.78, 0.7, 0.6, 0.5]) {
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= MAX_LENGTH) return data;
  }
  return null;
}

/**
 * The poster of an event and what the church's website shows with it. "Remplir
 * depuis l'affiche" reads the poster and fills the empty fields of the whole
 * form (title, dates, place… when the form has them); the person checks them
 * before saving.
 */
export function PosterFields({ labels, values = {}, canRead }: { labels: PosterLabels; values?: PosterValues; canRead: boolean }) {
  const box = useRef<HTMLFieldSetElement>(null);
  const [poster, setPoster] = useState<string | null>(values.poster ?? null);
  const [fresh, setFresh] = useState("");
  const [removed, setRemoved] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  async function pick(file: File | undefined) {
    if (!file) return;
    setMessage(labels.preparing);
    try {
      const data = await shrink(file);
      if (!data) {
        setMessage(labels.tooBig);
        return;
      }
      setPoster(data);
      setFresh(data);
      setRemoved(false);
      setMessage("");
    } catch {
      setMessage(labels.tooBig);
    }
  }

  function setField(form: HTMLFormElement, name: string, value: string, always = false) {
    if (!value) return;
    const field = form.elements.namedItem(name);
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) {
      if (field.disabled) return;
      if (always || !field.value.trim()) field.value = value;
    }
  }

  function fill() {
    if (!poster) return;
    setMessage(labels.reading);
    startTransition(async () => {
      const result = await readPoster(poster).catch(() => ({ ok: false as const, error: "failed" as const }));
      if (!result.ok) {
        setMessage(result.error === "noKey" ? labels.noKey : labels.failed);
        return;
      }
      const form = box.current?.closest("form");
      if (!form) return;
      const r: PosterReading = result.reading;
      setField(form, "title_fr", r.title);
      setField(form, "kind", r.kind, true);
      setField(form, "start_date", r.start_date, true);
      setField(form, "end_date", r.end_date, true);
      setField(form, "start_time", r.start_time, true);
      setField(form, "venue", r.venue);
      setField(form, "theme", r.theme);
      setField(form, "speakers", r.speakers);
      setField(form, "verse", r.verse);
      setField(form, "verse_ref", r.verse_ref);
      setField(form, "schedule", r.schedule);
      setField(form, "invitation", r.invitation);
      setMessage(labels.filled);
    });
  }

  return (
    <fieldset ref={box} className="flex flex-col gap-4 rounded-lg border border-neutral-200 p-4">
      <legend className="px-1 text-body-sm font-semibold text-neutral-900">{labels.legend}</legend>
      <p className="text-body-sm text-neutral-600">{labels.help}</p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex aspect-[4/5] w-full max-w-48 shrink-0 items-center justify-center overflow-hidden rounded-md border border-neutral-200 bg-neutral-50">
          {poster ? (
            // A data URL kept with the event: no image service to go through.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} alt="" className="size-full object-cover" />
          ) : (
            <span className="px-3 text-center text-caption text-neutral-600">{labels.none}</span>
          )}
        </div>
        <div className="flex flex-col items-start gap-3">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-neutral-300 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-900 hover:bg-neutral-50">
            {poster ? labels.change : labels.pick}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => pick(event.target.files?.[0])} />
          </label>
          {poster && (
            <button
              type="button"
              className="text-body-sm font-medium text-link underline underline-offset-4"
              onClick={() => {
                setPoster(null);
                setFresh("");
                setRemoved(true);
              }}
            >
              {labels.remove}
            </button>
          )}
          {poster && canRead && (
            <Button type="button" variant="secondary" loading={pending} onClick={fill}>
              {labels.fill}
            </Button>
          )}
          <p role="status" className="text-body-sm text-neutral-700">{message}</p>
        </div>
      </div>
      <input type="hidden" name="poster" value={fresh} />
      <input type="hidden" name="poster_remove" value={removed ? "1" : ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="ev-theme" name="theme" label={labels.theme} optionalLabel={labels.optional} defaultValue={values.theme ?? ""} maxLength={300} />
        <Input id="ev-speakers" name="speakers" label={labels.speakers} helper={labels.speakersHelp} optionalLabel={labels.optional} defaultValue={values.speakers ?? ""} maxLength={300} />
        <Input id="ev-verse" name="verse" label={labels.verse} optionalLabel={labels.optional} defaultValue={values.verse ?? ""} maxLength={500} />
        <Input id="ev-verse_ref" name="verse_ref" label={labels.verseRef} optionalLabel={labels.optional} defaultValue={values.verse_ref ?? ""} maxLength={80} />
        <div className="sm:col-span-2">
          <Textarea id="ev-schedule" name="schedule" rows={2} label={labels.schedule} helper={labels.scheduleHelp} optionalLabel={labels.optional} defaultValue={values.schedule ?? ""} maxLength={600} />
        </div>
        <div className="sm:col-span-2">
          <Textarea id="ev-invitation" name="invitation" rows={3} label={labels.invitation} helper={labels.invitationHelp} optionalLabel={labels.optional} defaultValue={values.invitation ?? ""} maxLength={1200} />
        </div>
      </div>
    </fieldset>
  );
}

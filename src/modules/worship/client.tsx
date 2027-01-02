"use client";

import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { addSongFile, openSongFile, savePresence } from "./actions";
import { MAX_FILE_BYTES, PRESENCE, type Presence } from "./model";

const CHOSEN: Record<Presence, string> = { present: "has-checked:bg-success-soft has-checked:text-success-ink", absent: "has-checked:bg-danger-soft has-checked:text-danger-ink", excused: "has-checked:bg-warning-soft has-checked:text-warning-ink" };

/** The presence list: one touch per person. */
export function PresenceForm({ ministryId, rehearsal, people, marks, labels, text }: {
  ministryId: string;
  rehearsal: string;
  people: { id: string; name: string }[];
  marks: Record<string, string>;
  labels: ActionFormLabels;
  text: Record<Presence, string> & { save: string; all: string; count: string };
}) {
  const [states, setStates] = useState<Record<string, string>>(marks);
  const present = people.filter((person) => states[person.id] === "present").length;
  return (
    <ActionForm action={savePresence.bind(null, ministryId, rehearsal)} labels={labels} submitLabel={text.save} connected>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="text-body-sm font-semibold text-neutral-900">{text.count.replace("{present}", String(present)).replace("{total}", String(people.length))}</p>
        <Button type="button" variant="secondary" onClick={() => setStates((now) => Object.fromEntries(people.map((person) => [person.id, now[person.id] ?? "present"])))}>{text.all}</Button>
      </div>
      <ul className="flex flex-col divide-y divide-neutral-200">
        {people.map((person) => (
          <li key={person.id}>
            <fieldset className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2">
              <legend className="sr-only">{person.name}</legend>
              <span aria-hidden className="min-w-0 flex-1 basis-40 font-medium text-neutral-900">{person.name}</span>
              <span className="flex gap-1.5">
                {PRESENCE.map((state) => (
                  <label key={state} className={`flex min-h-11 cursor-pointer items-center rounded-md border border-neutral-500 px-3 text-body-sm font-medium has-checked:border-transparent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${CHOSEN[state]}`}>
                    <input type="radio" name={`p_${person.id}`} value={state} checked={states[person.id] === state} onChange={() => setStates((now) => ({ ...now, [person.id]: state }))} className="sr-only" />
                    {text[state]}
                  </label>
                ))}
              </span>
            </fieldset>
          </li>
        ))}
      </ul>
    </ActionForm>
  );
}

/** A phone photo of a page is made smaller before it leaves; a PDF goes as it is. */
async function lighter(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || (file.size <= 1_500_000 && file.type !== "image/webp")) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2400 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const pen = canvas.getContext("2d");
    if (!pen) return file;
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function SongFileForm({ songId, parts, labels, text }: { songId: string; parts: { value: string; label: string }[]; labels: ActionFormLabels; text: { file: string; fileHelp: string; part: string; title: string; titleHelp: string; add: string; tooLarge: string; wrongType: string } }) {
  return (
    <ActionForm
      action={async (formData) => {
        const file = formData.get("file");
        if (file instanceof File && file.size > 0) {
          const ready = await lighter(file);
          // Too heavy for one request: say so here, the server would only cut the connection.
          if (ready.size > MAX_FILE_BYTES) return { ok: false, error: "invalid", fields: { file: "fileTooLarge" } };
          formData.set("file", ready);
        }
        return addSongFile(songId, formData);
      }}
      labels={{ ...labels, fields: { ...labels.fields, fileTooLarge: text.tooLarge, fileType: text.wrongType } }}
      submitLabel={text.add}
      connected
      resetOnSuccess
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Input id="wf_file" name="file" type="file" accept="application/pdf,image/*" label={text.file} helper={text.fileHelp} required />
        <Select id="wf_part" name="part" label={text.part} defaultValue="all">
          {parts.map((part) => <option key={part.value} value={part.value}>{part.label}</option>)}
        </Select>
        <Input id="wf_title" name="title" label={text.title} helper={text.titleHelp} maxLength={160} />
      </div>
    </ActionForm>
  );
}

/** Opens a score. The page is opened during the press itself, or the phone would block it. */
export function OpenScore({ id, label, failed }: { id: string; label: string; failed: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={state === "busy"}
        className={buttonClasses("secondary")}
        onClick={async () => {
          setState("busy");
          const page = window.open("", "_blank");
          const url = await openSongFile(id).catch(() => null);
          if (url && page) page.location.replace(url);
          else if (url) window.location.assign(url);
          else page?.close();
          setState(url ? "idle" : "failed");
        }}
      >
        {label}
      </button>
      {state === "failed" && <span role="alert" className="text-caption text-danger-ink">{failed}</span>}
    </span>
  );
}

const SPECIAL = "special";
/** Which service: one of the church's, whose name and hour fill themselves in, or a special programme named by hand. */
export function ProgrammeFields({ services, initial, text }: {
  services: { value: string; title: string; time: string; label: string }[];
  initial: { kind: string; title: string; held_on: string; starts_at: string };
  text: { service: string; special: string; title: string; date: string; time: string };
}) {
  const known = initial.kind === "service" ? services.find((row) => row.title === initial.title) : undefined;
  const [choice, setChoice] = useState(known?.value ?? (initial.title ? SPECIAL : (services[0]?.value ?? SPECIAL)));
  const service = services.find((row) => row.value === choice);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <input type="hidden" name="kind" value={service ? "service" : "special"} />
      <Select id="wp_service" label={text.service} value={choice} onChange={(event) => setChoice(event.target.value)}>
        {services.map((row) => <option key={row.value} value={row.value}>{row.label}</option>)}
        <option value={SPECIAL}>{text.special}</option>
      </Select>
      {service ? <input type="hidden" name="title" value={service.title} /> : <Input id="wp_title" name="title" label={text.title} maxLength={160} defaultValue={known ? "" : initial.title} required />}
      <Input id="wp_date" name="held_on" type="date" label={text.date} defaultValue={initial.held_on} required />
      <Input key={choice} id="wp_time" name="starts_at" type="time" label={text.time} defaultValue={known?.value === choice || !service ? initial.starts_at : service.time} />
    </div>
  );
}

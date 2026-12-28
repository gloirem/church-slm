"use client";

import { useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { addPersonFile, readPersonFile, removePersonFile } from "./people-actions";

export interface PersonFileLabels {
  none: string;
  add: string;
  saving: string;
  open: string;
  remove: string;
  removeConfirm: string;
  failed: string;
  type: string;
  tooLarge: string;
}

const asText = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
/** A phone picture brought down to 1 400 px. */
async function light(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

/** Papers kept with a person's record: photos of documents and PDF files of 2 MB at most. */
export function PersonFiles({ personId, files, labels }: { personId: string; files: { id: string; name: string; detail: string }[]; labels: PersonFileLabels }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function add(list: FileList) {
    setBusy(true);
    setProblem(null);
    for (const file of Array.from(list)) {
      if (!file.type.startsWith("image/") && file.type !== "application/pdf") setProblem(`${labels.type} (${file.name})`);
      else if (file.type === "application/pdf" && file.size > 2_000_000) setProblem(`${labels.tooLarge} (${file.name})`);
      else {
        const result = await (file.type === "application/pdf" ? asText(file) : light(file)).then((data) => addPersonFile(personId, file.name, data)).catch(() => null);
        if (!result?.ok) setProblem(`${labels.failed} (${file.name})`);
      }
    }
    setBusy(false);
  }
  async function open(id: string, name: string) {
    setProblem(null);
    const data = await readPersonFile(id).catch(() => null);
    if (!data) return setProblem(labels.failed);
    const url = URL.createObjectURL(await (await fetch(data)).blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = /\.\w{2,4}$/.test(name) ? name : `${name}${data.startsWith("data:application/pdf") ? ".pdf" : ".jpg"}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className="flex flex-col gap-4">
      {files.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{labels.none}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <button type="button" onClick={() => void open(file.id, file.name)} className="flex min-h-11 min-w-0 items-center gap-3 text-left">
                <Icon name="file" className="size-5 shrink-0 text-brand" />
                <span className="min-w-0">
                  <span className="block truncate text-body font-medium text-link underline underline-offset-4">{file.name}</span>
                  <span className="block text-caption text-neutral-600">{file.detail}</span>
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(labels.removeConfirm.replace("{name}", file.name))) return;
                  setBusy(true);
                  const result = await removePersonFile(file.id).catch(() => null);
                  setProblem(result?.ok ? null : labels.failed);
                  setBusy(false);
                }}
                className={buttonClasses("ghost", "min-h-10 px-3 py-1.5 text-body-sm")}
              >
                {labels.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" multiple accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label={labels.add} onChange={(event) => { if (event.target.files?.length) void add(event.target.files); event.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className={buttonClasses("secondary")}>
          <Icon name="plus" className="size-4" />
          {busy ? labels.saving : labels.add}
        </button>
        <span role="status" className="text-body-sm font-medium text-danger">{problem ?? ""}</span>
      </div>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { attachRequestFile, readRequestFile } from "./desk-actions";

export interface RequestFileLabels {
  title: string;
  none: string;
  add: string;
  saving: string;
  failed: string;
  open: string;
  close: string;
}
export interface RequestFile {
  id: string;
  name: string;
  detail: string;
}

/** A phone photo brought down to 1 000 px, light enough for a weak network. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const draw = (side: number, quality: number) => {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  };
  const picture = draw(1000, 0.7);
  return picture.length <= 690_000 ? picture : draw(800, 0.5);
}

/** Photos of the quote, the invoice or the receipt that support a request. */
export function RequestFiles({ requestId, files, canAdd, labels, attach = attachRequestFile, read = readRequestFile }: { requestId: string; files: RequestFile[]; canAdd: boolean; labels: RequestFileLabels; attach?: typeof attachRequestFile; read?: typeof readRequestFile }) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picture, setPicture] = useState<{ name: string; data: string } | null>(null);

  async function add(file: File) {
    setSaving(true);
    setFailed(false);
    try {
      const result = await attach(requestId, file.name, await shrink(file));
      setFailed(!result.ok);
    } catch {
      setFailed(true);
    }
    setSaving(false);
  }
  async function open(file: RequestFile) {
    setFailed(false);
    const data = await read(file.id).catch(() => null);
    if (!data) return setFailed(true);
    setPicture({ name: file.name, data });
    dialog.current?.showModal();
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-body-sm font-semibold text-neutral-900">{labels.title}</p>
      {files.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{labels.none}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {files.map((file) => (
            <li key={file.id}>
              <button type="button" onClick={() => void open(file)} aria-label={`${labels.open} ${file.name}`} className={buttonClasses("secondary", "max-w-full")}>
                <Icon name="image" className="size-4 shrink-0" />
                <span className="min-w-0 text-left">
                  <span className="block max-w-52 truncate">{file.name}</span>
                  <span className="block text-caption font-normal text-neutral-600">{file.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-label={labels.add}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void add(file);
              event.target.value = "";
            }}
          />
          <button type="button" disabled={saving} onClick={() => input.current?.click()} className={buttonClasses("secondary")}>
            {saving ? labels.saving : labels.add}
          </button>
        </div>
      )}
      <p role="status" className="text-caption text-danger empty:hidden">
        {failed ? labels.failed : ""}
      </p>
      <dialog ref={dialog} onClose={() => setPicture(null)} className="m-auto max-h-[92dvh] w-[min(94vw,60rem)] rounded-lg bg-neutral-0 p-4 text-neutral-900 backdrop:bg-black/60">
        {picture && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-body font-semibold">{picture.name}</p>
              <button type="button" onClick={() => dialog.current?.close()} className={buttonClasses("secondary")}>
                {labels.close}
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element -- a private picture held in memory, never served by an address */}
            <img src={picture.data} alt={picture.name} className="mx-auto h-auto max-w-full" />
          </div>
        )}
      </dialog>
    </div>
  );
}

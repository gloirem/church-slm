"use client";

import { useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { savePhoto } from "./actions";

/** A phone photo brought down to 700 px, light enough for a weak network. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 700 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const picture = canvas.toDataURL("image/jpeg", 0.78);
  return picture.length <= 490_000 ? picture : canvas.toDataURL("image/jpeg", 0.5);
}

export function AssetPhoto({ assetId, photo, name, canEdit, labels }: { assetId: string; photo: string | null; name: string; canEdit: boolean; labels: Record<"add" | "change" | "remove" | "saving" | "failed" | "removeConfirm", string> }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  async function send(read: () => Promise<string | null>) {
    setState("saving");
    try {
      setState((await savePhoto(assetId, await read())).ok ? "idle" : "failed");
    } catch {
      setState("failed");
    }
  }
  if (!photo && !canEdit) return null;
  return (
    <div className="flex flex-col gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture kept in the database */}
      {photo && <img src={photo} alt={name} className="max-h-72 w-full rounded-md bg-neutral-50 object-contain" />}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <input ref={input} type="file" accept="image/*" className="sr-only" aria-label={photo ? labels.change : labels.add} onChange={(event) => { const file = event.target.files?.[0]; if (file) void send(() => shrink(file)); event.target.value = ""; }} />
          <button type="button" disabled={state === "saving"} onClick={() => input.current?.click()} className={buttonClasses("secondary")}>
            <Icon name="image" className="size-4" />
            {state === "saving" ? labels.saving : photo ? labels.change : labels.add}
          </button>
          {photo && <button type="button" disabled={state === "saving"} onClick={() => { if (window.confirm(labels.removeConfirm)) void send(async () => null); }} className="py-2 text-body-sm font-semibold text-link">{labels.remove}</button>}
          {state === "failed" && <span role="alert" className="text-body-sm text-danger-ink">{labels.failed}</span>}
        </div>
      )}
    </div>
  );
}

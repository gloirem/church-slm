"use client";

import { useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { uploadMemberPhoto } from "./photo-actions";

export interface PhotoLabels {
  choose: string;
  change: string;
  saving: string;
  saved: string;
  failed: string;
  hint: string;
}

/** Shrinks a phone photo to a square-ish 600 px JPEG before it is sent (fast on a weak network). */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/jpeg", 0.85));
}

/** Take or choose a photo for the member's record and card. */
export function PhotoUpload({ personId, hasPhoto, labels, errors }: { personId: string; hasPhoto: boolean; labels: PhotoLabels; errors: Record<string, string> }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function send(file: File) {
    setState("saving");
    setMessage(null);
    try {
      const blob = await shrink(file).catch(() => file);
      const form = new FormData();
      form.set("photo", new File([blob], "photo.jpg", { type: blob.type || "image/jpeg" }));
      const result = await uploadMemberPhoto(personId, form);
      if (result.ok) setState("saved");
      else {
        setState("failed");
        const field = "fields" in result && result.fields ? Object.values(result.fields)[0] : undefined;
        setMessage((field && errors[field]) || ("error" in result && result.error ? errors[result.error] : null) || labels.failed);
      }
    } catch {
      setState("failed");
      setMessage(labels.failed);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="user"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void send(file);
          event.target.value = "";
        }}
      />
      <button type="button" disabled={state === "saving"} onClick={() => input.current?.click()} className={buttonClasses("secondary")}>
        <Icon name="image" className="size-4" />
        {state === "saving" ? labels.saving : hasPhoto ? labels.change : labels.choose}
      </button>
      <p className="text-caption text-neutral-600" role="status">
        {state === "saved" ? labels.saved : state === "failed" ? message : labels.hint}
      </p>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { uploadMemberPhoto } from "./photo-actions";
import { PhotoCrop, type CropLabels } from "./photo-crop";

export interface PhotoLabels {
  choose: string;
  change: string;
  crop: string;
  saving: string;
  saved: string;
  failed: string;
  unreadable: string;
  hint: string;
  cropping: CropLabels;
}

/** Takes or chooses a photo, places the face in the frame, then sends a light picture (fast on a weak network). */
export function PhotoUpload({ personId, current, labels, errors }: { personId: string; current: string | null; labels: PhotoLabels; errors: Record<string, string> }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [image, setImage] = useState<ImageBitmap | HTMLImageElement | null>(null);

  const refuse = (text: string) => {
    setState("failed");
    setMessage(text);
  };
  async function choose(file: File) {
    setState("idle");
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
    if (bitmap) setImage(bitmap);
    else refuse(labels.unreadable);
  }
  function again() {
    const picture = new Image();
    picture.crossOrigin = "anonymous";
    picture.onload = () => setImage(picture);
    picture.onerror = () => refuse(labels.unreadable);
    picture.src = current!;
  }
  async function send(photo: Blob) {
    setState("saving");
    setMessage(null);
    try {
      const form = new FormData();
      form.set("photo", new File([photo], "photo.jpg", { type: "image/jpeg" }));
      const result = await uploadMemberPhoto(personId, form);
      if (result.ok) return setState("saved");
      const field = result.fields ? Object.values(result.fields)[0] : undefined;
      refuse((field && errors[field]) || errors[result.error] || labels.failed);
    } catch {
      refuse(labels.failed);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-label={current ? labels.change : labels.choose}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void choose(file);
          event.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={state === "saving"} onClick={() => input.current?.click()} className={buttonClasses("secondary")}>
          <Icon name="image" className="size-4" />
          {state === "saving" ? labels.saving : current ? labels.change : labels.choose}
        </button>
        {current && (
          <button type="button" disabled={state === "saving"} onClick={again} className={buttonClasses("secondary")}>
            {labels.crop}
          </button>
        )}
      </div>
      <p className="max-w-xs text-caption text-neutral-600" role="status">
        {state === "saved" ? labels.saved : state === "failed" ? message : labels.hint}
      </p>
      {image && (
        <PhotoCrop
          image={image}
          labels={labels.cropping}
          onDone={(photo) => {
            setImage(null);
            if (photo) void send(photo);
          }}
        />
      )}
    </div>
  );
}

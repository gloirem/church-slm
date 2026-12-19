"use client";

import { useState } from "react";

/**
 * File input that reads the picture's pixel size in the browser and sends it
 * with the upload, so pages can reserve the right space before the image loads.
 */
export function ImageInput({
  id,
  label,
  helper,
  accept,
  disabled,
}: {
  id: string;
  label: string;
  helper: string;
  accept: string;
  disabled: boolean;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  async function measure(file: File | undefined) {
    setSize(null);
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      setSize({ width: bitmap.width, height: bitmap.height });
      bitmap.close();
    } catch {
      // Unknown size is allowed: the server stores the file without dimensions.
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-semibold text-neutral-900">
        {label}
      </label>
      <input
        id={id}
        name="file"
        type="file"
        accept={accept}
        disabled={disabled}
        aria-describedby={`${id}-helper`}
        onChange={(event) => measure(event.target.files?.[0])}
        className="block min-h-11 w-full rounded-md border border-neutral-500 bg-neutral-0 text-body-sm file:mr-3 file:min-h-11 file:border-0 file:bg-neutral-100 file:px-4 file:font-semibold disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-600"
      />
      <input type="hidden" name="width" value={size?.width ?? ""} />
      <input type="hidden" name="height" value={size?.height ?? ""} />
      <p id={`${id}-helper`} className="text-body-sm text-neutral-600">
        {helper}
        {size && ` · ${size.width} × ${size.height} px`}
      </p>
    </div>
  );
}

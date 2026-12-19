"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import type { VideoSource } from "./video";

/**
 * Video that costs no data until asked for: a still panel with one button.
 * The player is requested only after the tap, and never starts by itself.
 */
export function VideoPlayer({
  source,
  title,
  labels,
}: {
  source: Exclude<VideoSource, { kind: "link" }>;
  title: string;
  labels: { load: string; hint: string };
}) {
  const [loaded, setLoaded] = useState(false);

  if (loaded) {
    return source.kind === "youtube" ? (
      <iframe
        src={source.embedUrl}
        title={title}
        allow="accelerometer; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video w-full rounded-lg bg-neutral-900"
      />
    ) : (
      <video src={source.url} controls preload="metadata" className="aspect-video w-full rounded-lg bg-neutral-900" />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setLoaded(true)}
      className="on-dark group flex min-h-64 w-full flex-col items-center justify-center gap-4 rounded-lg bg-neutral-900 px-6 py-8 text-center text-white sm:aspect-video"
    >
      <span className="flex size-16 items-center justify-center rounded-full border-2 border-white/80 transition-colors group-hover:bg-white/10">
        <Icon name="play" className="size-7 translate-x-0.5" />
      </span>
      <span className="text-body-lg font-semibold">{labels.load}</span>
      <span className="max-w-sm text-body-sm text-white/80">{labels.hint}</span>
    </button>
  );
}

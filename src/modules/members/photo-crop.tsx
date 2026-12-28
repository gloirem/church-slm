"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";

export interface CropLabels {
  title: string;
  help: string;
  zoom: string;
  area: string;
  confirm: string;
  cancel: string;
}
/** The frame has the proportions of the photo on the card. */
const WIDTH = 300;
const HEIGHT = 394;

/** Places the face in the frame: drag the picture, zoom with the slider (or the wheel, or the arrow keys). */
export function PhotoCrop({ image, labels, onDone }: { image: ImageBitmap | HTMLImageElement; labels: CropLabels; onDone: (photo: Blob | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const least = Math.max(WIDTH / image.width, HEIGHT / image.height);
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState({ left: (WIDTH - image.width * least) / 2, top: (HEIGHT - image.height * least) / 2 });

  const kept = (left: number, top: number, z: number) => ({
    left: Math.min(0, Math.max(WIDTH - image.width * least * z, left)),
    top: Math.min(0, Math.max(HEIGHT - image.height * least * z, top)),
  });
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.fillStyle = "#eef1f6";
    g.fillRect(0, 0, WIDTH, HEIGHT);
    g.drawImage(image, at.left, at.top, image.width * least * zoom, image.height * least * zoom);
  }, [image, at, zoom, least]);

  function zoomTo(value: number) {
    const next = Math.max(1, Math.min(4, value));
    const ratio = next / zoom;
    setZoom(next);
    setAt(kept(WIDTH / 2 - (WIDTH / 2 - at.left) * ratio, HEIGHT / 2 - (HEIGHT / 2 - at.top) * ratio, next));
  }

  return (
    <dialog ref={dialog} onCancel={() => onDone(null)} aria-label={labels.title} className="m-auto w-[min(26rem,94vw)] rounded-xl border border-neutral-200 bg-neutral-0 p-5 text-neutral-900 backdrop:bg-black/60">
      <div className="flex flex-col gap-4">
        <h2 className="text-h3 font-semibold">{labels.title}</h2>
        <p className="text-body-sm text-neutral-700">{labels.help}</p>
        <canvas
          ref={canvas}
          width={WIDTH * 2}
          height={HEIGHT * 2}
          tabIndex={0}
          role="img"
          aria-label={labels.area}
          style={{ aspectRatio: `${WIDTH}/${HEIGHT}` }}
          className="mx-auto w-full max-w-[18.75rem] cursor-grab touch-none rounded-xl border-4 border-brand active:cursor-grabbing"
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, ...at };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start) return;
            const scale = WIDTH / event.currentTarget.getBoundingClientRect().width;
            setAt(kept(start.left + (event.clientX - start.x) * scale, start.top + (event.clientY - start.y) * scale, zoom));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(event) => zoomTo(zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={(event) => {
            const step = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[event.key];
            if (!step) return;
            event.preventDefault();
            setAt(kept(at.left + step[0]!, at.top + step[1]!, zoom));
          }}
        />
        <label className="flex items-center gap-3 text-body-sm font-medium">
          {labels.zoom}
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(event) => zoomTo(Number(event.target.value))} className="h-11 flex-1 accent-(--brand-primary)" />
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={buttonClasses("primary")} onClick={() => canvas.current?.toBlob((blob) => onDone(blob), "image/jpeg", 0.85)}>{labels.confirm}</button>
          <button type="button" className={buttonClasses("ghost")} onClick={() => onDone(null)}>{labels.cancel}</button>
        </div>
      </div>
    </dialog>
  );
}

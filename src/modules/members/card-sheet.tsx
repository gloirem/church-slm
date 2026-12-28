"use client";

import { useEffect, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { drawBack, drawFront, sideBySide, type CardData, type CardDesign, type CardWords } from "./card-draw";

export interface CardSheetLabels {
  preparing: string;
  failed: string;
  print: string;
  download: string;
  front: string;
  back: string;
}

interface Drawn {
  id: string;
  name: string;
  number: string;
  front: string;
  back: string;
}

/** Cards ready to print, front and back side by side at their real size, each one also as a picture to keep. */
export function CardSheet({ cards, design, words, labels, ready }: { cards: CardData[]; design: CardDesign; words: CardWords; labels: CardSheetLabels; ready: boolean }) {
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [failed, setFailed] = useState(false);
  const wanted = JSON.stringify([cards, design, words]);

  useEffect(() => {
    let stopped = false;
    const [list, look, text] = JSON.parse(wanted) as [CardData[], CardDesign, CardWords];
    (async () => {
      const done: Drawn[] = [];
      for (const card of list) {
        const [front, back] = await Promise.all([drawFront(card, look, text), drawBack(card, look, text)]);
        if (stopped) return;
        done.push({ id: card.id, name: card.name, number: card.number, front: front.toDataURL("image/png"), back: back.toDataURL("image/png") });
        setDrawn([...done]);
      }
      setFailed(false);
    })().catch(() => !stopped && setFailed(true));
    return () => {
      stopped = true;
    };
  }, [wanted]);

  async function download(id: string) {
    const card = cards.find((row) => row.id === id);
    if (!card) return;
    const [front, back] = await Promise.all([drawFront(card, design, words), drawBack(card, design, words)]);
    const blob = await new Promise<Blob | null>((resolve) => sideBySide(front, back).toBlob(resolve, "image/png"));
    if (!blob) return setFailed(true);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${card.number} ${card.name}.png`.replace(/[\\/:*?"<>|]/g, " ");
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }
  const shown = drawn.filter((row) => cards.some((card) => card.id === row.id));
  const all = shown.length === cards.length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {ready && (
          <button type="button" disabled={!all} onClick={() => window.print()} className={buttonClasses("primary")}>
            {labels.print}
          </button>
        )}
        <span role="status" className="text-body-sm text-neutral-700">{failed ? labels.failed : all ? "" : `${labels.preparing} ${shown.length}/${cards.length}`}</span>
      </div>
      <ul className="flex flex-col gap-8 print:gap-[5mm]">
        {shown.map((row) => (
          <li key={row.id} className="flex break-inside-avoid flex-col gap-3">
            <div className="grid gap-4 md:grid-cols-2 print:flex print:justify-center print:gap-[6mm]">
              {([["front", row.front], ["back", row.back]] as const).map(([side, src]) => (
                <figure key={side} className="flex flex-col gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element -- drawn in the browser */}
                  <img src={src} alt={`${labels[side]} : ${row.name}`} className="w-full rounded-[4.2%/6.6%] shadow-elev-2 print:h-[54mm] print:w-[85.6mm] print:shadow-none" />
                  <figcaption className="text-caption text-neutral-600 print:hidden">{labels[side]}</figcaption>
                </figure>
              ))}
            </div>
            {ready && (
              <div className="print:hidden">
                <button type="button" onClick={() => void download(row.id)} className={buttonClasses("secondary")}>
                  <Icon name="arrowDown" className="size-4" />
                  {labels.download}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

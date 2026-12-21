"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { cancelTicket, rateTicket } from "./public-actions";

export interface TicketLabels {
  cancel: string; cancelConfirm: string; cancelled: string; tooLate: string; failed: string;
  rateTitle: string; rating: string; comment: string; send: string; thanks: string; already: string; stars: string[];
}

/** What a ticket holder can do on their ticket page: cancel before the event, rate it once it has started. */
export function TicketActions({ code, canCancel, canRate, labels }: { code: string; canCancel: boolean; canRate: boolean; labels: TicketLabels }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const [rated, setRated] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {canCancel && (
        <div>
          <Button type="button" variant="secondary" disabled={pending} onClick={() => {
            if (!window.confirm(labels.cancelConfirm)) return;
            start(async () => {
              const answer = await cancelTicket(code);
              setMessage(answer === "done" ? { tone: "success", text: labels.cancelled } : answer === "too_late" ? { tone: "info", text: labels.tooLate } : { tone: "error", text: labels.failed });
              router.refresh();
            });
          }}>{labels.cancel}</Button>
        </div>
      )}
      {canRate && !rated && (
        <form className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const rating = Number(form.get("rating"));
          const comment = String(form.get("comment") ?? "");
          start(async () => {
            const answer = await rateTicket(code, rating, comment);
            if (answer === "done" || answer === "already") setRated(true);
            setMessage(answer === "done" ? { tone: "success", text: labels.thanks } : answer === "already" ? { tone: "info", text: labels.already } : { tone: "error", text: labels.failed });
          });
        }}>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-body font-semibold text-neutral-900">{labels.rateTitle}</legend>
            <span className="text-body-sm text-neutral-700">{labels.rating}</span>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-1 rounded-md border border-neutral-300 px-3 text-body-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                  <input type="radio" name="rating" value={value} required className="size-4" />{labels.stars[value - 1]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1 text-body-sm font-semibold text-neutral-900">{labels.comment}
            <textarea name="comment" rows={3} maxLength={1000} className="w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 py-2.5 text-body font-normal" />
          </label>
          <div><Button type="submit" disabled={pending}>{labels.send}</Button></div>
        </form>
      )}
    </div>
  );
}

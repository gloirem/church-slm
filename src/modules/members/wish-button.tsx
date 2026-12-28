"use client";

import { useRef, useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { markCelebration } from "./people-actions";
import { WhatsappMessage, type WhatsappLabels } from "./whatsapp-message";

/** Opens the wish of one celebration: choose husband or wife, change the message, send it, and keep the mark "envoyé". */
export function WishButton({ personId, kind, occursOn, sent, today, title, body, contacts, message, labels }: {
  personId: string;
  kind: string;
  occursOn: string;
  sent: boolean;
  today: boolean;
  title: string;
  body: string;
  contacts: { label: string; phone: string }[];
  message: string;
  labels: WhatsappLabels & { prepare: string; close: string; markSent: string; unmark: string };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const mark = (value: boolean) =>
    start(async () => {
      await markCelebration(personId, kind, occursOn, value).catch(() => null);
      dialog.current?.close();
    });
  return (
    <>
      <button
        type="button"
        className={buttonClasses(today && !sent ? "primary" : "secondary")}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Icon name="chat" className="size-4" />
        {labels.prepare}
      </button>
      <dialog ref={dialog} aria-label={title} onClose={() => setOpen(false)} className="m-auto w-[min(34rem,94vw)] rounded-xl border border-neutral-200 bg-neutral-0 p-5 text-left font-normal text-neutral-900 backdrop:bg-black/60">
        {open && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-h3 font-semibold">{title}</h2>
              <p className="text-body-sm text-neutral-600">{body}</p>
            </div>
            <WhatsappMessage contacts={contacts} message={message} labels={labels} onOpen={() => mark(true)} />
            <div className="flex flex-wrap justify-between gap-3 border-t border-neutral-200 pt-4">
              <button type="button" disabled={pending} className={buttonClasses("ghost")} onClick={() => mark(!sent)}>{sent ? labels.unmark : labels.markSent}</button>
              <button type="button" className={buttonClasses("ghost")} onClick={() => dialog.current?.close()}>{labels.close}</button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

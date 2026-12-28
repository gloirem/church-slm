"use client";

import { useId, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { whatsappLink } from "./celebrations";

export interface WhatsappLabels {
  to: string;
  number: string;
  message: string;
  original: string;
  copy: string;
  copied: string;
  open: string;
  noNumber: string;
}
const BOX = "w-full min-h-11 rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";

/** A message to read, change and send from one's own WhatsApp. Nothing leaves before the person presses send there. */
export function WhatsappMessage({ contacts, message, labels, onOpen }: { contacts: { label: string; phone: string }[]; message: string; labels: WhatsappLabels; onOpen?: () => void }) {
  const id = useId();
  const [phone, setPhone] = useState(contacts[0]?.phone ?? "");
  const [text, setText] = useState(message);
  const [copied, setCopied] = useState(false);
  const link = text.trim() ? whatsappLink(phone, text) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-to`} className="text-body-sm font-semibold text-neutral-900">{contacts.length > 1 ? labels.to : labels.number}</label>
        {contacts.length > 1 ? (
          <select id={`${id}-to`} value={phone} onChange={(event) => setPhone(event.target.value)} className={BOX}>
            {contacts.map((contact) => <option key={contact.phone} value={contact.phone}>{`${contact.label} · ${contact.phone}`}</option>)}
          </select>
        ) : (
          <input id={`${id}-to`} type="tel" value={phone} maxLength={32} placeholder="+243 97 000 00 00" onChange={(event) => setPhone(event.target.value)} className={BOX} />
        )}
        {!whatsappLink(phone, "x") && <p className="text-body-sm text-danger">{labels.noNumber}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-text`} className="text-body-sm font-semibold text-neutral-900">{labels.message}</label>
        <textarea id={`${id}-text`} rows={9} value={text} maxLength={2000} onChange={(event) => setText(event.target.value)} className={BOX} />
      </div>
      <div className="flex flex-wrap gap-3">
        {link ? (
          <a href={link} target="_blank" rel="noopener noreferrer" onClick={onOpen} className={buttonClasses("primary")}>
            <Icon name="chat" className="size-4" />
            {labels.open}
          </a>
        ) : (
          <button type="button" disabled className={buttonClasses("primary")}>{labels.open}</button>
        )}
        <button
          type="button"
          className={buttonClasses("secondary")}
          onClick={async () => {
            await navigator.clipboard.writeText(text).catch(() => undefined);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? labels.copied : labels.copy}
        </button>
        {text !== message && <button type="button" className={buttonClasses("ghost")} onClick={() => setText(message)}>{labels.original}</button>}
      </div>
    </div>
  );
}

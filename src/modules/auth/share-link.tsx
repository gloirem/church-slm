"use client";

import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { whatsappLink } from "./phone";

export interface ShareLinkLabels {
  field: string;
  copy: string;
  copied: string;
  whatsapp: string;
}

/** A secret link shown once: send it by WhatsApp, or copy it. Nothing leaves by itself. */
export function ShareLink({ id, link, phone, message, labels }: { id: string; link: string; phone: string | null; message: string; labels: ShareLinkLabels }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <Input id={id} label={labels.field} value={link} readOnly onFocus={(event) => event.currentTarget.select()} />
      <div className="flex flex-wrap items-center gap-3">
        <a href={whatsappLink(phone, `${message} ${link}`)} target="_blank" rel="noreferrer" className={buttonClasses("primary")}>
          {labels.whatsapp}
        </a>
        <Button type="button" variant="secondary" onClick={copy}>
          {labels.copy}
        </Button>
        {copied && <span className="text-body-sm font-medium text-neutral-900">{labels.copied}</span>}
      </div>
    </div>
  );
}

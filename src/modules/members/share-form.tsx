"use client";

import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";

export interface ShareLabels {
  whatsapp: string;
  message: string;
  copy: string;
  copied: string;
  download: string;
  poster: string;
  code: string;
}

interface Poster {
  church: string;
  logo: string | null;
  title: string;
  lines: string[];
}

function printPoster(poster: Poster, link: string, picture: string) {
  const dark = "#142a46";
  const page = window.open("", "_blank", "width=800,height=1000");
  if (!page) return;
  const d = page.document;
  d.title = poster.title;
  d.body.style.cssText = `margin:0;padding:18mm 14mm;font-family:Georgia,serif;color:${dark};text-align:center`;
  const add = (tag: string, text: string, style: string) => {
    const node = d.createElement(tag);
    node.textContent = text;
    node.style.cssText = style;
    d.body.append(node);
    return node;
  };
  const image = (src: string, style: string) => {
    const node = d.createElement("img");
    node.src = src;
    node.alt = "";
    node.style.cssText = style;
    d.body.append(node);
  };
  if (poster.logo) image(new URL(poster.logo, window.location.origin).href, "width:32mm;height:32mm;object-fit:contain");
  add("p", poster.church, "font-size:22pt;margin:4mm 0 10mm");
  add("h1", poster.title, "font-size:40pt;line-height:1.1;margin:0 0 8mm");
  image(picture, "width:105mm;height:105mm");
  for (const line of poster.lines) add("p", line, "font:15pt Arial,sans-serif;margin:3mm 0");
  add("p", link, "font:700 13pt Arial,sans-serif;margin:6mm 0 0;word-break:break-all");
  page.setTimeout(() => page.print(), 500);
}

/** The link of the online membership form: by WhatsApp, as a QR code to keep, or on a poster to print. */
export function ShareForm({ link, labels, poster }: { link: string; labels: ShareLabels; poster: Poster }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const [picture, setPicture] = useState("");
  useEffect(() => {
    if (canvas.current) void QRCode.toCanvas(canvas.current, link, { width: 220, margin: 2, color: { dark: "#142a46" } });
    void QRCode.toDataURL(link, { width: 900, margin: 2, color: { dark: "#142a46" } }).then(setPicture);
  }, [link]);

  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
      <canvas ref={canvas} role="img" aria-label={labels.code} className="size-[220px] shrink-0 rounded-lg border border-neutral-200" />
      <div className="flex min-w-0 flex-col gap-4">
        <p className="text-body-sm font-medium break-all text-neutral-900">{link}</p>
        <div className="flex flex-wrap gap-3">
          <a href={`https://wa.me/?text=${encodeURIComponent(labels.message)}`} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary")}>{labels.whatsapp}</a>
          <button
            type="button"
            className={buttonClasses("secondary")}
            onClick={async () => {
              await navigator.clipboard.writeText(link).catch(() => undefined);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? labels.copied : labels.copy}
          </button>
          {picture && <a href={picture} download="QR devenir membre.png" className={buttonClasses("secondary")}>{labels.download}</a>}
          <button type="button" disabled={!picture} className={buttonClasses("secondary")} onClick={() => printPoster(poster, link, picture)}>{labels.poster}</button>
        </div>
      </div>
    </div>
  );
}

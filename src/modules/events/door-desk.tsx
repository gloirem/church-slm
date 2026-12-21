"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { checkIn } from "./actions";
import { cleanCode, TICKET_CODE, type CheckInResult } from "./model";

export interface DoorLabels {
  scan: string;
  stopScan: string;
  noCamera: string;
  code: string;
  check: string;
  busy: string;
  search: string;
  tick: string;
  ticked: string;
  guests: string;
  result: Record<"checked_in" | "already" | "not_found" | "not_open" | "waitlisted" | "cancelled" | "error", string>;
  due: string;
  empty: string;
}
export interface DoorPerson {
  id: string;
  name: string;
  ticket: string;
  guests: number;
  checkedIn: boolean;
}

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** The ticket code from a scanned QR: the ticket link or the bare code. */
function codeFrom(text: string): string | null {
  const match = /([A-HJ-NP-Z2-9]{12})(?:[/?#]|$)/.exec(text.trim().toUpperCase());
  return match ? match[1] : null;
}

export function DoorDesk({ planId, labels, people, locale }: { planId: string; labels: DoorLabels; people: DoorPerson[]; locale: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<(CheckInResult & { reason?: string }) | { status: "error"; reason: string } | null>(null);
  const [code, setCode] = useState("");
  const [filter, setFilter] = useState("");
  const [scanning, setScanning] = useState(false);
  const supported = useSyncExternalStore(
    () => () => {},
    () => "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia,
    () => null,
  );
  const [cameraFailed, setCameraFailed] = useState(false);
  const canScan = cameraFailed ? false : supported;
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);

  const send = (input: { code?: string; registrationId?: string }) =>
    new Promise<void>((resolve) => {
      start(async () => {
        const answer = await checkIn(planId, input);
        setResult(answer);
        resolve();
      });
    });

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: new (options: { formats: string[] }) => Detector }).BarcodeDetector;
        const detector = new Ctor({ formats: ["qr_code"] });
        timer = setInterval(async () => {
          if (busy.current || !video.current || video.current.readyState < 2) return;
          const found = await detector.detect(video.current).catch(() => []);
          const scanned = found.length ? codeFrom(found[0].rawValue) : null;
          if (!scanned) return;
          busy.current = true;
          await send({ code: scanned });
          setTimeout(() => { busy.current = false; }, 2000);
        }, 400);
      } catch {
        setCameraFailed(true);
        setScanning(false);
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  const status = result?.status ?? null;
  const tone = status === "checked_in" ? "success" : status === "already" ? "pending" : "error";
  const shown = filter.trim().length >= 2
    ? people.filter((person) => `${person.name} ${person.ticket}`.toLowerCase().includes(filter.trim().toLowerCase()))
    : people.filter((person) => !person.checkedIn).slice(0, 30);

  return (
    <div className="flex flex-col gap-5">
      {result && (
        <Notice tone={tone} title={"name" in result && result.name ? result.name : undefined}>
          {labels.result[status ?? "error"]}
          {"guests" in result && result.guests ? ` · ${labels.guests.replace("{count}", String(result.guests))}` : ""}
          {"due" in result && result.due && result.due > 0 && result.currency ? ` · ${labels.due.replace("{amount}", new Intl.NumberFormat(locale, { style: "currency", currency: result.currency, maximumFractionDigits: result.currency === "CDF" ? 0 : 2 }).format(result.due))}` : ""}
        </Notice>
      )}
      <div className="flex flex-col gap-3">
        {canScan && (
          <Button type="button" variant={scanning ? "secondary" : "primary"} onClick={() => setScanning((value) => !value)}>
            {scanning ? labels.stopScan : labels.scan}
          </Button>
        )}
        {canScan === false && <p className="text-caption text-neutral-600">{labels.noCamera}</p>}
        {scanning && <video ref={video} muted playsInline className="aspect-square w-full max-w-sm rounded-lg bg-neutral-900 object-cover" />}
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = cleanCode(code);
            if (!TICKET_CODE.test(value)) { setResult({ status: "not_found" }); return; }
            void send({ code: value }).then(() => setCode(""));
          }}
        >
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-body-sm font-medium" htmlFor="ev-door-code">
            {labels.code}
            <input id="ev-door-code" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" autoCapitalize="characters" inputMode="text"
              className="min-h-11 rounded-md border border-neutral-400 px-3 font-mono uppercase tracking-widest" maxLength={20} />
          </label>
          <Button type="submit" disabled={pending}>{pending ? labels.busy : labels.check}</Button>
        </form>
      </div>
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-body-sm font-medium" htmlFor="ev-door-search">
          {labels.search}
          <input id="ev-door-search" value={filter} onChange={(event) => setFilter(event.target.value)} className="min-h-11 rounded-md border border-neutral-400 px-3" autoComplete="off" />
        </label>
        {shown.length === 0 ? <p className="text-body-sm text-neutral-600">{labels.empty}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {shown.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{person.name}</span>
                  <span className="block font-mono text-caption text-neutral-600">{person.ticket}{person.guests ? ` · ${labels.guests.replace("{count}", String(person.guests))}` : ""}</span>
                </span>
                {person.checkedIn ? <span className="text-caption font-medium text-success-ink">{labels.ticked}</span> : (
                  <Button type="button" variant="secondary" disabled={pending} onClick={() => void send({ registrationId: person.id })}>{labels.tick}</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

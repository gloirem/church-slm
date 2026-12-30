"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { subscribePhone, testPhone, unsubscribePhone } from "./actions";

export interface NotifyLabels { title: string; body: string; on: string; onBody: string; enable: string; disable: string; test: string; tested: string; denied: string; install: string; unsupported: string; failed: string; wait: string }

const bytes = (key: string) => Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (sign) => sign.charCodeAt(0));

/** Lets this phone ring at the hour of a call. */
export function NotifyCard({ publicKey, locale, labels }: { publicKey: string; locale: string; labels: NotifyLabels }) {
  const [state, setState] = useState<"unknown" | "off" | "on" | "denied" | "install" | "unsupported">("unknown");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    let left = false;
    void (async () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      let next: typeof state = "off";
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) next = apple && !standalone ? "install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const known = await navigator.serviceWorker.getRegistration();
        const phone = await known?.pushManager.getSubscription();
        // The server may have forgotten this phone, or it was somebody else's: it is told again, silently.
        if (phone && Notification.permission === "granted") next = (await subscribePhone(JSON.stringify(phone.toJSON()), locale)).ok ? "on" : "off";
      }
      if (!left) setState(next);
    })().catch(() => !left && setState("off"));
    return () => {
      left = true;
    };
  }, [locale]);

  const enable = () =>
    start(async () => {
      setMessage("");
      try {
        const answer = await Notification.requestPermission();
        if (answer !== "granted") return setState(answer === "denied" ? "denied" : "off");
        await navigator.serviceWorker.register("/sw.js");
        const worker = await navigator.serviceWorker.ready;
        const phone = (await worker.pushManager.getSubscription()) ?? (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) }));
        const saved = await subscribePhone(JSON.stringify(phone.toJSON()), locale);
        if (!saved.ok) return setMessage(labels.failed);
        setState("on");
        await testPhone(phone.endpoint);
        setMessage(labels.tested);
      } catch {
        setMessage(labels.failed);
      }
    });
  const withPhone = (run: (phone: PushSubscription) => Promise<void>) =>
    start(async () => {
      try {
        const phone = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
        if (phone) await run(phone);
        else setState("off");
      } catch {
        setMessage(labels.failed);
      }
    });

  if (state === "unknown") return null;
  const text = { off: labels.body, on: labels.onBody, denied: labels.denied, install: labels.install, unsupported: labels.unsupported }[state];
  return (
    <section className="flex flex-col gap-3 rounded-[24px] border border-neutral-200 bg-neutral-0 p-4 md:p-6">
      <h2 className="text-h3 font-bold text-neutral-900">{state === "on" ? labels.on : labels.title}</h2>
      <p className="text-body-sm text-neutral-700">{text}</p>
      {(state === "off" || state === "on") && (
        <div className="flex flex-wrap gap-2">
          {state === "off" ? (
            <Button type="button" onClick={enable} disabled={pending}>{pending ? labels.wait : labels.enable}</Button>
          ) : (
            <>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => withPhone(async (phone) => setMessage((await testPhone(phone.endpoint)).ok ? labels.tested : labels.failed))}>{labels.test}</Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => withPhone(async (phone) => { await unsubscribePhone(phone.endpoint); await phone.unsubscribe(); setMessage(""); setState("off"); })}>{labels.disable}</Button>
            </>
          )}
        </div>
      )}
      <p role="status" className="text-body-sm text-neutral-900 empty:hidden">{message}</p>
    </section>
  );
}

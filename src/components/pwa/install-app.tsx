"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface InstallLabels {
  title: string;
  body: string;
  install: string;
  later: string;
  iosTitle: string;
  iosBody: string;
  done: string;
}

const LATER_KEY = "cos-install-later";
const LATER_DAYS = 14;

function laterActive(): boolean {
  try {
    const value = Number(window.localStorage.getItem(LATER_KEY) ?? 0);
    return value > Date.now();
  } catch {
    return false;
  }
}

/** Registers the service worker that makes the site installable (production only). */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Not installable in this browser: the site works as before.
    });
  }, []);
  return null;
}

/**
 * "Installer l'application": on Android, the browser's own install window; on
 * iPhone, the two taps to add it to the home screen. Hidden once installed,
 * and for two weeks after "Plus tard". `tone="dark"`: for the sign-in card,
 * stacked so the text keeps the full width.
 */
export function InstallApp({ labels, tone = "light" }: { labels: InstallLabels; tone?: "light" | "dark" }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [mode, setMode] = useState<"hidden" | "android" | "ios" | "done">("hidden");

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || laterActive()) return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    // Reading the device once on arrival; the install event may come later.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ios) setMode("ios");
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
      setMode("android");
    };
    const onInstalled = () => setMode("done");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function later() {
    try {
      window.localStorage.setItem(LATER_KEY, String(Date.now() + LATER_DAYS * 864e5));
    } catch {
      // Storage unavailable: hidden for this visit only.
    }
    setMode("hidden");
  }

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    setPrompt(null);
    setMode(choice?.outcome === "accepted" ? "done" : "hidden");
  }

  if (mode === "hidden") return null;
  const dark = tone === "dark";
  if (mode === "done") {
    return (
      <p role="status" className={dark ? "rounded-[20px] bg-white/10 px-4 py-3 text-body-sm text-white" : "rounded-lg bg-success-soft px-4 py-3 text-body-sm text-neutral-900"}>
        {labels.done}
      </p>
    );
  }
  return (
    <section
      aria-label={mode === "ios" ? labels.iosTitle : labels.title}
      className={
        dark
          ? "flex flex-col gap-3 rounded-[20px] border border-white/15 bg-white/[0.06] p-4"
          : "flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-0 p-4 shadow-elev-1 sm:flex-row sm:items-center sm:justify-between"
      }
    >
      <div className="flex flex-col gap-1">
        <p className={dark ? "text-body font-semibold text-white" : "text-body font-semibold text-neutral-900"}>{mode === "ios" ? labels.iosTitle : labels.title}</p>
        <p className={dark ? "text-body-sm text-white/80 [@media(min-width:840px)_and_(max-height:640px)]:hidden" : "text-body-sm text-neutral-600"}>{mode === "ios" ? labels.iosBody : labels.body}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {mode === "android" && <Button type="button" onClick={install} className={dark ? "flex-1" : undefined}>{labels.install}</Button>}
        <Button type="button" variant="ghost" onClick={later}>{labels.later}</Button>
      </div>
    </section>
  );
}

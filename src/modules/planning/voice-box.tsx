"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

interface SpeechEvent { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
interface Speech { lang: string; interimResults: boolean; onresult: ((event: SpeechEvent) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void }
const engine = () => {
  const page = window as unknown as { SpeechRecognition?: new () => Speech; webkitSpeechRecognition?: new () => Speech };
  return page.SpeechRecognition ?? page.webkitSpeechRecognition;
};

export interface VoiceLabels { speak: string; listening: string; example: string; writeLabel: string; fill: string; denied: string; nothing: string; heard: string }

/** One sentence, spoken or dictated with the keyboard's own microphone, fills the form. */
export function VoiceBox({ labels, language, onSentence }: { labels: VoiceLabels; language: string; onSentence: (sentence: string) => void }) {
  const can = useSyncExternalStore(() => () => {}, () => Boolean(engine()), () => false);
  const [state, setState] = useState<"idle" | "listening">("idle");
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState("");
  const [typed, setTyped] = useState("");
  const speech = useRef<Speech | null>(null);
  useEffect(() => () => speech.current?.abort(), []);

  function listen() {
    if (state === "listening") return speech.current?.stop();
    const Engine = engine();
    if (!Engine) return;
    const one = new Engine();
    speech.current = one;
    let said = "";
    one.lang = language;
    one.interimResults = true;
    one.onresult = (event) => {
      said = Array.from(event.results, (result) => result[0].transcript).join(" ").trim();
      setWords(said);
    };
    one.onerror = (event) => setProblem(event.error === "not-allowed" || event.error === "service-not-allowed" ? labels.denied : event.error === "aborted" ? "" : labels.nothing);
    one.onend = () => {
      setState("idle");
      if (said) {
        setProblem("");
        onSentence(said);
      }
    };
    setProblem("");
    setWords("");
    setState("listening");
    try {
      one.start();
    } catch {
      setState("idle");
    }
  }

  function fill() {
    if (!typed.trim()) return;
    setWords(typed.trim());
    onSentence(typed.trim());
    setTyped("");
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
      {can && (
        <button type="button" onClick={listen} aria-pressed={state === "listening"} className={buttonClasses("primary", cn("w-full min-h-14 text-body", state === "listening" && "animate-pulse"))}>
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>
          {state === "listening" ? labels.listening : labels.speak}
        </button>
      )}
      <p className="text-body-sm text-neutral-600">{labels.example}</p>
      <div role="status" className="text-body-sm text-neutral-900">{problem || (words && `${labels.heard} ${words}`)}</div>
      {!can && (
        <div className="flex gap-2">
          <input aria-label={labels.writeLabel} value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); fill(); } }} maxLength={300} autoComplete="off" className="block min-h-11 w-full min-w-0 rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900" />
          <button type="button" onClick={fill} className={buttonClasses("secondary", "shrink-0")}>{labels.fill}</button>
        </div>
      )}
    </div>
  );
}

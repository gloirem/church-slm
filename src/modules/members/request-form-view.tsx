"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { sendMemberForm, type RequestResult } from "./request-actions";

export type RequestFormLabels = Record<"submit" | "sending" | "privacy" | "done" | "doneBody" | "again" | "failed" | "check" | "tooMany" | "later", string> & { fields: Record<string, string>; invalid: string };

/** The member form on the church's website. Inside the website's page it tells its height, so there is one scroll only. */
export function RequestFormView({ labels, site, children }: { labels: RequestFormLabels; site: string | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<RequestResult | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [turn, setTurn] = useState(0);
  const tell = (message: Record<string, unknown>) => {
    if (site && window.parent !== window) for (const origin of [site, site.replace("://", "://www.")]) window.parent.postMessage({ from: "member-form", ...message }, origin);
  };

  useEffect(() => {
    const element = box.current;
    if (!element || window.parent === window) return;
    const send = () => tell({ height: Math.ceil(element.getBoundingClientRect().height) });
    const watch = new ResizeObserver(send);
    watch.observe(element);
    send();
    return () => watch.disconnect();
  });

  function show(fields: Record<string, string>, form: HTMLFormElement): string[] {
    for (const control of form.querySelectorAll("[aria-invalid]")) control.removeAttribute("aria-invalid");
    return Object.entries(fields).map(([name, key]) => {
      const control = form.elements.namedItem(name);
      const input = control instanceof HTMLElement ? control : null;
      input?.setAttribute("aria-invalid", "true");
      const label = input && "labels" in input ? (input as HTMLInputElement).labels?.[0]?.textContent : null;
      const message = labels.fields[key] ?? labels.invalid;
      return label ? `${label.trim()} : ${message}` : message;
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setResult(null);
    start(async () => {
      const outcome = await sendMemberForm(data).catch(() => ({ ok: false, error: "failed" }) as const);
      setProblems(outcome.ok ? [] : show(("fields" in outcome && outcome.fields) || {}, form));
      setResult(outcome);
      if (outcome.ok) {
        tell({ sent: true });
        window.scrollTo({ top: 0 });
      }
    });
  }

  return (
    <div ref={box} className="flex flex-col gap-6 pb-2">
      {result?.ok ? (
        <Notice tone="success" title={labels.done}>
          <p>{labels.doneBody}</p>
          <div className="mt-4">
            <Button type="button" variant="secondary" onClick={() => { setResult(null); setTurn(turn + 1); }}>{labels.again}</Button>
          </div>
        </Notice>
      ) : (
        <form key={turn} noValidate onSubmit={onSubmit} className="flex flex-col gap-8">
          {children}
          <p className="text-body-sm text-neutral-600">{labels.privacy}</p>
          {result && (
            <Notice tone="error" title={labels.failed}>
              <p>{result.error === "invalid" ? labels.check : result.error === "tooMany" ? labels.tooMany : labels.later}</p>
              {problems.length > 0 && <ul className="mt-1 list-disc pl-4">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
            </Notice>
          )}
          <div>
            <Button type="submit" loading={pending}>{pending ? labels.sending : labels.submit}</Button>
          </div>
        </form>
      )}
    </div>
  );
}

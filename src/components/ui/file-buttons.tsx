"use client";

import { useState } from "react";
import { localizePath } from "@/lib/routing";
import type { Locale } from "@/i18n/config";
import { buttonClasses } from "./button";

export interface FileLabels {
  pdf?: string;
  pptx?: string;
  xlsx?: string;
  busy: string;
  failed: string;
}
const nameIn = (header: string | null) => {
  const full = header?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
  return full ? decodeURIComponent(full) : null;
};

/** Buttons that prepare a file and save it. They stay busy while the file is made, and say so when it fails. */
export function FileButtons({ locale, path, query = {}, labels }: { locale: Locale; path: string; query?: Record<string, string>; labels: FileLabels }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(format: "pdf" | "pptx" | "xlsx") {
    setBusy(format);
    setProblem(null);
    try {
      const answer = await fetch(`${localizePath(locale, path)}?${new URLSearchParams({ ...query, format })}`);
      if (!answer.ok || !answer.headers.get("content-disposition")) {
        const text = answer.headers.get("content-type")?.startsWith("text/plain") ? await answer.text() : "";
        throw new Error(text);
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await answer.blob());
      link.download = nameIn(answer.headers.get("content-disposition")) ?? `document.${format}`;
      document.body.append(link);
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(link.href);
        link.remove();
      }, 4000);
    } catch {
      setProblem(labels.failed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {(["pdf", "pptx", "xlsx"] as const).filter((format) => labels[format]).map((format) => (
        <button key={format} type="button" onClick={() => save(format)} disabled={busy !== null} aria-busy={busy === format} className={buttonClasses("secondary", "print:hidden")}>
          {busy === format ? labels.busy : labels[format]}
        </button>
      ))}
      {problem && (
        <p role="alert" className="basis-full text-body-sm font-semibold text-danger-ink">
          {problem}
        </p>
      )}
    </>
  );
}

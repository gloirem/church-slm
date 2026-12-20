"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { submitApplication, type ApplyResult } from "./public-actions";

export interface ApplyLabels {
  firstName: string; lastName: string; phone: string; email: string; city: string; choice: string; programmes: string; courses: string;
  motivation: string; background: string; optional: string; privacy: string; submit: string; submitting: string; sentTitle: string; sentBody: string;
  errors: Record<Exclude<ApplyResult, { ok: true }>["error"], string>;
}

const field = "w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";
const label = "flex flex-col gap-1 text-body-sm font-semibold text-neutral-900";

/** The public application form. The hidden "website" field catches robots. */
export function ApplyForm({ programmes, courses, labels }: { programmes: { id: string; title: string }[]; courses: { id: string; title: string }[]; labels: ApplyLabels }) {
  const [status, setStatus] = useState<"idle" | "busy" | "sent" | keyof ApplyLabels["errors"]>("idle");
  if (status === "sent") return <Notice tone="success"><strong>{labels.sentTitle}</strong> {labels.sentBody}</Notice>;
  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("busy");
    const value = (key: string) => String(form.get(key) ?? "");
    const result = await submitApplication({
      first_name: value("first_name"), last_name: value("last_name"), phone: value("phone"), email: value("email"), city: value("city"),
      choice: value("choice"), motivation: value("motivation"), background: value("background"), website: value("website"),
    });
    setStatus(result.ok ? "sent" : result.error);
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{labels.firstName}<input name="first_name" required maxLength={80} autoComplete="given-name" className={field} /></label>
        <label className={label}>{labels.lastName}<input name="last_name" required maxLength={80} autoComplete="family-name" className={field} /></label>
        <label className={label}>{labels.email}<input name="email" type="email" required maxLength={200} autoComplete="email" className={field} /></label>
        <label className={label}>{labels.phone} <span className="font-normal text-neutral-600">{labels.optional}</span><input name="phone" type="tel" maxLength={40} autoComplete="tel" className={field} /></label>
        <label className={label}>{labels.city} <span className="font-normal text-neutral-600">{labels.optional}</span><input name="city" maxLength={120} autoComplete="address-level2" className={field} /></label>
        <label className={label}>{labels.choice}
          <select name="choice" required defaultValue="" className={field}>
            <option value="" disabled>—</option>
            {programmes.length > 0 && <optgroup label={labels.programmes}>{programmes.map((row) => <option key={row.id} value={`programme:${row.id}`}>{row.title}</option>)}</optgroup>}
            {courses.length > 0 && <optgroup label={labels.courses}>{courses.map((row) => <option key={row.id} value={`course:${row.id}`}>{row.title}</option>)}</optgroup>}
          </select>
        </label>
      </div>
      <label className={label}>{labels.motivation} <span className="font-normal text-neutral-600">{labels.optional}</span><textarea name="motivation" rows={4} maxLength={2000} className={field} /></label>
      <label className={label}>{labels.background} <span className="font-normal text-neutral-600">{labels.optional}</span><input name="background" maxLength={300} className={field} /></label>
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <p className="text-caption text-neutral-600">{labels.privacy}</p>
      {status !== "idle" && status !== "busy" && <Notice tone="error">{labels.errors[status]}</Notice>}
      <Button type="submit" disabled={status === "busy"}>{status === "busy" ? labels.submitting : labels.submit}</Button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { registerPublic, type RegisterError } from "./public-actions";

export interface RegisterLabels {
  firstName: string; lastName: string; phone: string; email: string; guests: string; contactHint: string; optional: string; consent: string;
  submit: string; submitting: string; waitlistSubmit: string; alreadyTitle: string; alreadyBody: string; errors: Record<RegisterError, string>;
}

const field = "w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";
const label = "flex flex-col gap-1 text-body-sm font-semibold text-neutral-900";

/** The public registration form. The hidden "website" field catches robots. */
export function RegisterForm({ eventSlug, maxGuests, full, labels, ticketPath }: { eventSlug: string; maxGuests: number; full: boolean; labels: RegisterLabels; ticketPath: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "busy" | "already" | RegisterError>("idle");
  if (status === "already") return <Notice tone="info" title={labels.alreadyTitle}>{labels.alreadyBody}</Notice>;
  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "");
    setStatus("busy");
    const result = await registerPublic({
      event_slug: eventSlug, first_name: value("first_name"), last_name: value("last_name"), phone: value("phone"), email: value("email"),
      guests: Number(value("guests") || 0), consent: form.get("consent") === "on", website: value("website"),
    });
    if (!result.ok) return setStatus(result.error);
    if (result.status === "already" || !result.ticket) return setStatus("already");
    router.push(ticketPath.replace("{code}", result.ticket));
  }
  const error = status !== "idle" && status !== "busy" ? labels.errors[status] : null;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{labels.firstName}<input name="first_name" required maxLength={80} autoComplete="given-name" className={field} /></label>
        <label className={label}>{labels.lastName}<input name="last_name" required maxLength={80} autoComplete="family-name" className={field} /></label>
        <label className={label}>{labels.phone}<input name="phone" type="tel" maxLength={40} autoComplete="tel" className={field} /></label>
        <label className={label}>{labels.email}<input name="email" type="email" maxLength={200} autoComplete="email" className={field} /></label>
      </div>
      <p className="text-caption text-neutral-600">{labels.contactHint}</p>
      {maxGuests > 0 && (
        <label className={`${label} max-w-xs`}>{labels.guests}
          <select name="guests" defaultValue="0" className={field}>
            {Array.from({ length: maxGuests + 1 }, (_, index) => <option key={index} value={index}>{index}</option>)}
          </select>
        </label>
      )}
      <label className="flex items-start gap-2 text-body-sm text-neutral-800">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4" />
        <span>{labels.consent}</span>
      </label>
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div><Button type="submit" disabled={status === "busy"}>{status === "busy" ? labels.submitting : full ? labels.waitlistSubmit : labels.submit}</Button></div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AGE_BANDS, CHANNELS, LANGUAGES, REFERRAL_SOURCES, REQUESTS } from "./model";
import { submitPublicResponse, type PublicResponseResult } from "./public-actions";

export interface RespondLabels {
  requestsLegend: string;
  requests: Record<string, string>;
  name: string;
  optional: string;
  ageBand: string;
  ageBands: Record<string, string>;
  minorNote: string;
  consent: string;
  consentHelp: string;
  phone: string;
  email: string;
  channel: string;
  channels: Record<string, string>;
  language: string;
  languages: Record<string, string>;
  prayer: string;
  referral: string;
  referrals: Record<string, string>;
  privacy: string;
  submit: string;
  submitting: string;
  sentTitle: string;
  sentBody: string;
  again: string;
  errors: Record<Exclude<PublicResponseResult, { ok: true }>["error"] | "noRequest", string>;
}

const field = "w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";
const label = "flex flex-col gap-1 text-body-sm font-semibold text-neutral-900";

/** The online answer form of a campaign. Nothing is required but one request; contact details only with consent. */
export function RespondForm({ code, locale, labels }: { code: string; locale: string; labels: RespondLabels }) {
  const [status, setStatus] = useState<"idle" | "busy" | "sent" | keyof RespondLabels["errors"]>("idle");
  const [consent, setConsent] = useState(false);
  const [age, setAge] = useState("unknown");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const requests = form.getAll("requests").map(String);
    if (requests.length === 0) return setStatus("noRequest");
    setStatus("busy");
    const result = await submitPublicResponse(code, {
      requests,
      name: String(form.get("name") ?? ""),
      age_band: age,
      consent: consent && age !== "minor",
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      channel: String(form.get("channel") ?? ""),
      language: String(form.get("language") ?? ""),
      prayer: String(form.get("prayer") ?? ""),
      referral: String(form.get("referral") ?? ""),
      website: String(form.get("website") ?? ""),
    });
    setStatus(result.ok ? "sent" : result.error);
  }

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success" title={labels.sentTitle}>{labels.sentBody}</Notice>
        <Button type="button" variant="secondary" className="self-start" onClick={() => { setStatus("idle"); setConsent(false); setAge("unknown"); }}>{labels.again}</Button>
      </div>
    );
  }
  const showContact = consent && age !== "minor";
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-body-sm font-semibold text-neutral-900">{labels.requestsLegend}</legend>
        {REQUESTS.map((request) => (
          <label key={request} className="flex items-center gap-2 text-body"><input type="checkbox" name="requests" value={request} className="size-5" /> {labels.requests[request]}</label>
        ))}
      </fieldset>
      <label className={label}><span>{labels.name} <span className="font-normal text-neutral-600">({labels.optional})</span></span><input name="name" maxLength={120} autoComplete="name" className={field} /></label>
      <label className={label}>{labels.ageBand}
        <select name="age_band" value={age} onChange={(event) => setAge(event.target.value)} className={field}>
          {AGE_BANDS.map((band) => <option key={band} value={band}>{labels.ageBands[band]}</option>)}
        </select>
      </label>
      {age === "minor" ? (
        <Notice tone="info">{labels.minorNote}</Notice>
      ) : (
        <label className="flex items-start gap-2 text-body">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 size-5" />
          <span>{labels.consent}<span className="block text-body-sm text-neutral-600">{labels.consentHelp}</span></span>
        </label>
      )}
      {showContact && (
        <div className="grid gap-4 md:grid-cols-2">
          <label className={label}>{labels.phone}<input name="phone" type="tel" maxLength={40} autoComplete="tel" className={field} /></label>
          <label className={label}>{labels.email}<input name="email" type="email" maxLength={200} autoComplete="email" className={field} /></label>
          <label className={label}>{labels.channel}
            <select name="channel" defaultValue="" className={field}>
              <option value="">—</option>
              {CHANNELS.map((channel) => <option key={channel} value={channel}>{labels.channels[channel]}</option>)}
            </select>
          </label>
          <label className={label}>{labels.language}
            <select name="language" defaultValue={locale === "en" ? "en" : "fr"} className={field}>
              {LANGUAGES.map((language) => <option key={language} value={language}>{labels.languages[language]}</option>)}
            </select>
          </label>
        </div>
      )}
      <label className={label}><span>{labels.prayer} <span className="font-normal text-neutral-600">({labels.optional})</span></span><textarea name="prayer" maxLength={1000} rows={3} className={field} /></label>
      <label className={label}>{labels.referral}
        <select name="referral" defaultValue="" className={field}>
          <option value="">—</option>
          {REFERRAL_SOURCES.map((source) => <option key={source} value={source}>{labels.referrals[source]}</option>)}
        </select>
      </label>
      {/* Left empty by people; robots fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <p className="text-body-sm text-neutral-600">{labels.privacy}</p>
      {status !== "idle" && status !== "busy" && <Notice tone="error">{labels.errors[status]}</Notice>}
      <Button type="submit" className="self-start" disabled={status === "busy"}>{status === "busy" ? labels.submitting : labels.submit}</Button>
    </form>
  );
}

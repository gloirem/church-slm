"use client";

import { useCallback, useEffect, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { recordActivity, recordResponse, type FieldResult } from "./actions";
import { AGE_GROUPS, bandOf, CHANNELS, FIELD_REQUESTS, LANGUAGES, parseQueue, QUEUE_KEY, type QueuedRecord } from "./model";

export interface FieldLabels {
  campaign: string;
  place: string;
  noPlace: string;
  date: string;
  activityTitle: string;
  reached: string;
  prayers: string;
  infoRequests: string;
  decisions: string;
  team: string;
  notes: string;
  needsPastor: string;
  sendActivity: string;
  responseTitle: string;
  responseHelp: string;
  requests: Record<string, string>;
  name: string;
  consent: string;
  consentHelp: string;
  ageBand: string;
  ageGroups: Record<string, string>;
  notSaid: string;
  sex: string;
  woman: string;
  man: string;
  needs: string;
  reconciliations: string;
  tracts: string;
  bibles: string;
  testimony: string;
  cost: string;
  currency: string;
  tooManyDecisions: string;
  guardian: string;
  phone: string;
  email: string;
  channel: string;
  channels: Record<string, string>;
  language: string;
  languages: Record<string, string>;
  prayerRequest: string;
  sendResponse: string;
  sent: string;
  savedOffline: string;
  pending: string;
  sendNow: string;
  errors: Record<Exclude<FieldResult, { ok: true }>["error"], string>;
}

const field = "w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";
const labelClass = "flex flex-col gap-1 text-body-sm font-semibold text-neutral-900";

function readQueue(): QueuedRecord[] {
  try {
    return parseQueue(window.localStorage.getItem(QUEUE_KEY));
  } catch {
    return [];
  }
}
function writeQueue(queue: QueuedRecord[]) {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Storage unavailable: the record stays only in this page.
  }
}
async function send(record: QueuedRecord): Promise<FieldResult | "offline"> {
  try {
    const payload = { ...record.data, campaign_id: record.campaignId, client_ref: record.clientRef };
    return record.kind === "activity" ? await recordActivity(payload) : await recordResponse(payload);
  } catch {
    return "offline";
  }
}

/**
 * Field forms that keep working without network: a record that cannot be sent is kept on
 * this phone and sent again when the connection returns. Each record carries its own
 * reference, so sending it twice records it once.
 */
export function FieldForms({ campaigns, locations, today, labels }: { campaigns: { id: string; title: string; branchId: string }[]; locations: { id: string; campaign_id: string; name: string }[]; today: string; labels: FieldLabels }) {
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? "");
  const [queue, setQueue] = useState<QueuedRecord[]>([]);
  const [message, setMessage] = useState<{ tone: "ok" | "info" | "error"; text: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const [ageGroup, setAgeGroup] = useState("");
  const ageBand = bandOf(ageGroup);
  const [busy, setBusy] = useState(false);

  const flush = useCallback(async () => {
    const pending = readQueue();
    setQueue(pending);
    if (pending.length === 0) return;
    const left: QueuedRecord[] = [];
    for (const record of pending) {
      const result = await send(record);
      if (result === "offline" || (!result.ok && result.error === "signedOut")) left.push(record);
    }
    writeQueue(left);
    setQueue(left);
  }, []);

  useEffect(() => {
    // Read what this phone still holds once the page is shown, then whenever the network returns.
    const first = window.setTimeout(() => void flush(), 0);
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("online", onOnline);
    };
  }, [flush]);

  async function submit(kind: QueuedRecord["kind"], form: HTMLFormElement) {
    const formData = new FormData(form);
    const data: QueuedRecord["data"] = {};
    for (const [key, value] of formData.entries()) {
      if (typeof value !== "string") continue;
      if (key === "requests") data.requests = [...((data.requests as string[] | undefined) ?? []), value];
      else data[key] = value;
    }
    if (kind === "response" && !(data.requests as string[] | undefined)?.length) return setMessage({ tone: "error", text: labels.errors.invalid });
    if (kind === "activity" && Number(data.decisions || 0) > Number(data.people_reached || 0)) return setMessage({ tone: "error", text: labels.tooManyDecisions });
    const branchId = campaigns.find((campaign) => campaign.id === campaignId)?.branchId ?? "";
    if (kind === "response") Object.assign(data, { branch_id: branchId, age_band: ageBand });
    const record: QueuedRecord = { kind, clientRef: crypto.randomUUID(), campaignId, savedAt: new Date().toISOString(), data };
    setBusy(true);
    const result = typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : await send(record);
    setBusy(false);
    if (result === "offline") {
      const next = [...readQueue(), record];
      writeQueue(next);
      setQueue(next);
      setMessage({ tone: "info", text: labels.savedOffline });
      form.reset();
      setConsent(false);
      setAgeGroup("");
      return;
    }
    if (!result.ok) return setMessage({ tone: "error", text: labels.errors[result.error] });
    setMessage({ tone: "ok", text: labels.sent });
    form.reset();
    setConsent(false);
    setAgeGroup("");
  }

  const places = locations.filter((location) => location.campaign_id === campaignId);
  const contactOk = consent && (ageBand !== "minor");
  return (
    <div className="flex flex-col gap-5">
      <label className={labelClass} htmlFor="fd_campaign">
        {labels.campaign}
        <select id="fd_campaign" className={field} value={campaignId} onChange={(event) => setCampaignId(event.target.value)}>
          {campaigns.map((campaign) => (
            <option key={campaign.id} value={campaign.id}>{campaign.title}</option>
          ))}
        </select>
      </label>
      {queue.length > 0 && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-soft p-3 text-body-sm text-warning-ink">
          {labels.pending.replace("{count}", String(queue.length))}
          <button type="button" className={buttonClasses("secondary", "min-h-9 px-3 py-1 text-body-sm")} onClick={() => void flush()}>{labels.sendNow}</button>
        </p>
      )}
      <div aria-live="polite">
        {message && <p className={`rounded-md p-3 text-body-sm ${message.tone === "ok" ? "bg-success-soft text-success-ink" : message.tone === "info" ? "bg-info-soft text-info-ink" : "bg-danger-soft text-danger-ink"}`}>{message.text}</p>}
      </div>

      <form
        className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit("activity", event.currentTarget);
        }}
      >
        <h2 className="font-display text-h3 font-semibold text-neutral-900">{labels.activityTitle}</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>{labels.date}<input name="activity_on" type="date" defaultValue={today} max={today} required className={field} /></label>
          <label className={labelClass}>
            {labels.place}
            <select name="location_id" className={field} defaultValue="">
              <option value="">{labels.noPlace}</option>
              {places.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>{labels.reached}<input name="people_reached" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.prayers}<input name="prayers" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.infoRequests}<input name="info_requests" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.decisions}<input name="decisions" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.reconciliations}<input name="reconciliations" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.tracts}<input name="tracts" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.bibles}<input name="bibles" inputMode="numeric" pattern="\d*" className={field} /></label>
          <label className={labelClass}>{labels.team}<input name="team_present" inputMode="numeric" pattern="\d*" className={field} /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>{labels.cost}<input name="cost" inputMode="decimal" className={field} /></label>
          <label className={labelClass}>{labels.currency}<select name="cost_currency" className={field} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></select></label>
        </div>
        <label className={labelClass}>{labels.testimony}<textarea name="testimony" rows={3} maxLength={4000} className={field} /></label>
        <label className={labelClass}>{labels.notes}<textarea name="notes" rows={2} maxLength={2000} className={field} /></label>
        <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="needs_pastor" className="size-5" /> {labels.needsPastor}</label>
        <button type="submit" disabled={busy || !campaignId} className={buttonClasses("primary", "self-start")}>{labels.sendActivity}</button>
      </form>

      <form
        className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit("response", event.currentTarget);
        }}
      >
        <h2 className="font-display text-h3 font-semibold text-neutral-900">{labels.responseTitle}</h2>
        <p className="text-body-sm text-neutral-700">{labels.responseHelp}</p>
        <fieldset className="grid grid-cols-2 gap-2 text-body-sm">
          {FIELD_REQUESTS.map((request) => (
            <label key={request} className="flex items-center gap-2"><input type="checkbox" name="requests" value={request} className="size-5" /> {labels.requests[request]}</label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>{labels.date}<input name="responded_on" type="date" defaultValue={today} max={today} required className={field} /></label>
          <label className={labelClass}>{labels.place}<input name="place" maxLength={200} className={field} /></label>
          <label className={`${labelClass} col-span-2`}>{labels.name}<input name="full_name" maxLength={160} autoComplete="off" className={field} /></label>
          <label className={labelClass}>
            {labels.ageBand}
            <select name="age_group" className={field} value={ageGroup} onChange={(event) => setAgeGroup(event.target.value)}>
              <option value="">{labels.notSaid}</option>
              {AGE_GROUPS.map((group) => <option key={group} value={group}>{labels.ageGroups[group]}</option>)}
            </select>
          </label>
          <label className={labelClass}>{labels.sex}<select name="sex" className={field} defaultValue=""><option value="">{labels.notSaid}</option><option value="F">{labels.woman}</option><option value="M">{labels.man}</option></select></label>
          <label className={labelClass}>
            {labels.language}
            <select name="language" className={field} defaultValue="fr">
              {LANGUAGES.map((language) => <option key={language} value={language}>{labels.languages[language]}</option>)}
            </select>
          </label>
        </div>
        <label className="flex items-start gap-2 text-body-sm"><input type="checkbox" name="consent_follow_up" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 size-5" /> <span><strong>{labels.consent}</strong><span className="block text-neutral-600">{labels.consentHelp}</span></span></label>
        {consent && ageBand === "minor" && <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="guardian_consent" className="size-5" /> {labels.guardian}</label>}
        {(contactOk || (consent && ageBand === "minor")) && (
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>{labels.phone}<input name="phone" type="tel" maxLength={40} autoComplete="off" className={field} /></label>
            <label className={labelClass}>{labels.email}<input name="email" type="email" maxLength={200} autoComplete="off" className={field} /></label>
            <label className={`${labelClass} col-span-2`}>
              {labels.channel}
              <select name="channel" className={field} defaultValue="phone">
                {CHANNELS.map((channel) => <option key={channel} value={channel}>{labels.channels[channel]}</option>)}
              </select>
            </label>
          </div>
        )}
        <label className={labelClass}>{labels.needs}<textarea name="needs" rows={2} maxLength={1000} className={field} /></label>
        <label className={labelClass}>{labels.prayerRequest}<textarea name="prayer_request" rows={2} maxLength={1000} className={field} /></label>
        <button type="submit" disabled={busy || !campaignId} className={buttonClasses("primary", "self-start")}>{labels.sendResponse}</button>
      </form>
    </div>
  );
}

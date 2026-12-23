"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useRouter } from "next/navigation";
import { sendServiceReport } from "./actions";
import { attendanceTotal, labelOf, moneyTotals, OUTBOX_KEY, parseOutbox, weekdayOf, type Answers, type Department, type MoneyLine, type MyReport, type MyService, type ReportPayload, type SendError, type SendResult, type ServiceField } from "./model";

export interface ReportLabels {
  date: string;
  service: string;
  chooseService: string;
  otherService: string;
  otherName: string;
  total: string;
  yes: string;
  no: string;
  less: string;
  more: string;
  amounts: string;
  usd: string;
  cdf: string;
  witness: string;
  witnessHelp: string;
  note: string;
  discreet: string;
  optional: string;
  send: string;
  sending: string;
  sent: string;
  offline: string;
  waiting: string;
  missing: string;
  errors: Record<SendError, string>;
}

function readOutbox(): ReportPayload[] {
  try {
    return parseOutbox(window.localStorage.getItem(OUTBOX_KEY));
  } catch {
    return [];
  }
}
function writeOutbox(list: ReportPayload[]) {
  try {
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
async function send(payload: ReportPayload): Promise<SendResult | "offline"> {
  if (navigator.onLine === false) return "offline";
  try {
    return await sendServiceReport(payload);
  } catch {
    return "offline";
  }
}

/** Reports kept on this phone, sent again as soon as the network is back. A refused one is shown, never dropped in silence. */
export function ServiceOutbox({ waiting, errors }: { waiting: string; errors: Record<SendError, string> }) {
  const [count, setCount] = useState(0);
  const [refused, setRefused] = useState<SendError | null>(null);
  const router = useRouter();
  const flush = useCallback(async () => {
    const list = readOutbox();
    if (list.length > 0) {
      const left: ReportPayload[] = [];
      let sent = 0;
      for (const payload of list) {
        const result = await send(payload);
        if (result === "offline" || (!result.ok && (result.error === "signedOut" || result.error === "failed"))) left.push(payload);
        else if (result.ok) sent += 1;
        else setRefused(result.error);
      }
      // A report added while these were leaving stays.
      const seen = new Set(list.map((payload) => payload.clientRef));
      writeOutbox([...left, ...readOutbox().filter((payload) => !seen.has(payload.clientRef))]);
      if (sent > 0) {
        window.dispatchEvent(new Event("cos-outbox-sent"));
        router.refresh();
      }
    }
    setCount(readOutbox().length);
  }, [router]);
  useEffect(() => {
    const first = window.setTimeout(() => void flush(), 0);
    const again = () => void flush();
    window.addEventListener("online", again);
    window.addEventListener("cos-outbox", again);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("online", again);
      window.removeEventListener("cos-outbox", again);
    };
  }, [flush]);
  if (count === 0 && !refused) return null;
  return (
    <p role="status" className={`rounded-2xl px-4 py-3 text-body-sm font-semibold ${refused ? "bg-danger-soft text-danger-ink" : "bg-warning-soft text-warning-ink"}`}>
      {refused ? errors[refused] : `${waiting} (${count})`}
    </p>
  );
}

const box = "min-h-12 w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3 text-body text-neutral-900";
const legend = "text-body font-semibold text-neutral-900";

/** One department's report: large buttons, a few questions, one tap to send. */
export function ReportForm({ department, services, day, today, categories, initial, labels, locale }: { department: Department; services: MyService["services"]; day: string; today: string; categories: readonly string[]; initial: MyReport | null; labels: ReportLabels; locale: string }) {
  const { target, fields, discreet } = department.form;
  const [heldOn, setHeldOn] = useState(initial?.held_on ?? day);
  const offered = services.filter((service) => service.weekday === weekdayOf(heldOn)).map((service) => ({ value: service.label.fr ?? service.label.en ?? "", label: labelOf(service.label, locale) }));
  const known = initial?.occasion && offered.some((service) => service.value === initial.occasion);
  const [occasion, setOccasion] = useState(initial?.occasion ? (known ? initial.occasion : "other") : "");
  const [other, setOther] = useState(initial?.occasion && !known ? initial.occasion : "");
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initial?.answers ?? {}).filter(([key]) => key !== "lines").map(([key, value]) => [key, String(value)])),
  );
  const [money, setMoney] = useState<Record<string, string>>({});
  const [note, setNote] = useState(initial?.note ?? "");
  const [witness, setWitness] = useState(initial?.witness ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "wait" | "error"; text: string } | null>(null);

  // A report kept for lack of network has left: say so.
  useEffect(() => {
    const left = () => setMessage((current) => (current?.tone === "wait" ? { tone: "ok", text: labels.sent } : current));
    window.addEventListener("cos-outbox-sent", left);
    return () => window.removeEventListener("cos-outbox-sent", left);
  }, [labels.sent]);

  const set = (key: string, value: string) => setAnswers((current) => ({ ...current, [key]: value }));
  const lines: MoneyLine[] = categories.flatMap((category) =>
    (["USD", "CDF"] as const).map((currency) => ({ category, currency, amount: (money[`${currency}:${category}`] ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".") })),
  ).filter((line) => line.amount !== "");
  const totals = moneyTotals(lines);
  const format = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const chosen = occasion === "other" || (offered.length === 0 && target !== "none") ? other.trim() : occasion;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const missing =
      (target !== "none" && !chosen) ||
      fields.some((field) => field.r && !(answers[field.k] ?? "").trim()) ||
      (target === "offering" && (!witness.trim() || lines.length === 0));
    if (missing) return setMessage({ tone: "error", text: labels.missing });
    if (lines.some((line) => !/^\d+(\.\d{1,2})?$/.test(String(line.amount)))) return setMessage({ tone: "error", text: labels.errors.invalid });
    const clean: Answers = Object.fromEntries(Object.entries(answers).filter(([, value]) => value.trim() !== ""));
    if (target === "offering") clean.lines = lines;
    const payload: ReportPayload = { clientRef: crypto.randomUUID(), ministryId: department.id, reportId: initial?.id ?? null, heldOn, occasion: chosen || null, answers: clean, note: note.trim() || null, witness: witness.trim() || null };
    setBusy(true);
    const result = await send(payload);
    setBusy(false);
    if (result !== "offline" && !result.ok) return setMessage({ tone: "error", text: labels.errors[result.error] });
    if (result === "offline") {
      if (!writeOutbox([...readOutbox(), payload])) return setMessage({ tone: "error", text: labels.errors.failed });
      window.dispatchEvent(new Event("cos-outbox"));
    }
    setMessage({ tone: result === "offline" ? "wait" : "ok", text: result === "offline" ? labels.offline : labels.sent });
  }

  if (message && message.tone !== "error") {
    return (
      <div role="status" className="flex flex-col items-center gap-4 rounded-2xl bg-neutral-0 px-6 py-10 text-center">
        <span className={`flex size-16 items-center justify-center rounded-full text-white ${message.tone === "ok" ? "bg-success" : "bg-warning"}`}><Icon name={message.tone === "ok" ? "check" : "offline"} className="size-8" /></span>
        <p className="text-h4 font-bold text-neutral-900">{message.text}</p>
      </div>
    );
  }

  const question = (field: ServiceField) => {
    const id = `sv_${field.k}`;
    const label = (
      <span className={legend}>
        {labelOf(field.l, locale)}
        {!field.r && <span className="block text-caption font-normal text-neutral-600">{labels.optional}</span>}
      </span>
    );
    const value = answers[field.k] ?? "";
    if (field.t === "y") {
      return (
        <fieldset key={field.k} className="flex flex-wrap items-center justify-between gap-3">
          <legend className="contents">{label}</legend>
          <div className="flex gap-2">
            {(["true", "false"] as const).map((option) => (
              <button key={option} type="button" aria-pressed={value === option} onClick={() => set(field.k, value === option ? "" : option)} className="min-h-12 min-w-20 rounded-xl border border-neutral-300 px-4 font-semibold aria-pressed:border-transparent aria-pressed:bg-brand aria-pressed:text-white">
                {option === "true" ? labels.yes : labels.no}
              </button>
            ))}
          </div>
        </fieldset>
      );
    }
    if (field.t === "t") {
      return (
        <label key={field.k} htmlFor={id} className="flex flex-col gap-2">
          {label}
          <textarea id={id} rows={2} maxLength={500} value={value} onChange={(event) => set(field.k, event.target.value)} className={`${box} py-3`} />
        </label>
      );
    }
    const step = (by: number) => set(field.k, String(Math.min(999_999, Math.max(0, (Number(value) || 0) + by))));
    return (
      <div key={field.k} className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0 flex-1">{label}</label>
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" aria-label={`${labels.less} : ${labelOf(field.l, locale)}`} onClick={() => step(-1)} className="service-step">−</button>
          <input id={id} inputMode="numeric" autoComplete="off" value={value} placeholder="0" onChange={(event) => set(field.k, event.target.value.replace(/\D/g, "").slice(0, 6))} className="min-h-12 w-[4.75rem] rounded-xl border border-neutral-300 bg-neutral-0 text-center text-h4 font-bold tabular-nums" />
          <button type="button" aria-label={`${labels.more} : ${labelOf(field.l, locale)}`} onClick={() => step(1)} className="service-step">+</button>
        </div>
      </div>
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl bg-neutral-0 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor="sv_date" className="flex flex-col gap-2">
          <span className={legend}>{labels.date}</span>
          <input id="sv_date" type="date" required max={today} value={heldOn} onChange={(event) => { setHeldOn(event.target.value); setOccasion(""); }} className={box} />
        </label>
        {offered.length > 0 && (
          <label htmlFor="sv_service" className="flex flex-col gap-2">
            <span className={legend}>{labels.service}{target === "none" && <span className="ml-1.5 text-body-sm font-normal text-neutral-600">({labels.optional})</span>}</span>
            <select id="sv_service" value={occasion} onChange={(event) => setOccasion(event.target.value)} className={box}>
              <option value="">{labels.chooseService}</option>
              {offered.map((service) => <option key={service.value} value={service.value}>{service.label}</option>)}
              <option value="other">{labels.otherService}</option>
            </select>
          </label>
        )}
        {(occasion === "other" || (offered.length === 0 && target !== "none")) && (
          <label htmlFor="sv_other" className="flex flex-col gap-2 sm:col-span-2">
            <span className={legend}>{labels.otherName}</span>
            <input id="sv_other" type="text" maxLength={120} value={other} onChange={(event) => setOther(event.target.value)} className={box} />
          </label>
        )}
      </div>

      {target === "offering" && (
        <fieldset className="flex flex-col gap-3">
          <legend className={`${legend} mb-3`}>{labels.amounts}</legend>
          {categories.map((category, index) => (
            <div key={category} className="flex flex-col gap-1.5">
              <span className="text-body-sm font-semibold text-neutral-700">{category}</span>
              <div className="grid grid-cols-2 gap-2">
                {(["USD", "CDF"] as const).map((currency) => (
                  <label key={currency} className="relative" htmlFor={`sv_${currency}_${index}`}>
                    <span className="sr-only">{category}, {currency === "USD" ? labels.usd : labels.cdf}</span>
                    <input id={`sv_${currency}_${index}`} inputMode="decimal" autoComplete="off" placeholder="0" value={money[`${currency}:${category}`] ?? ""} onChange={(event) => setMoney((current) => ({ ...current, [`${currency}:${category}`]: event.target.value }))} className={`${box} pr-14 text-right font-bold tabular-nums`} />
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-caption font-semibold text-neutral-600">{currency}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <p className="service-total"><span>{labels.total}</span><b>{format(totals.USD)} USD</b><b>{format(totals.CDF)} CDF</b></p>
          <label htmlFor="sv_witness" className="flex flex-col gap-2">
            <span className={legend}>{labels.witness}</span>
            <input id="sv_witness" type="text" maxLength={120} value={witness} onChange={(event) => setWitness(event.target.value)} className={box} />
            <span className="text-body-sm text-neutral-600">{labels.witnessHelp}</span>
          </label>
        </fieldset>
      )}

      {fields.map(question)}
      {target === "attendance" && <p className="service-total"><span>{labels.total}</span><b>{format(attendanceTotal(answers))}</b></p>}

      {discreet ? (
        <p className="rounded-xl bg-neutral-100 px-4 py-3 text-body-sm text-neutral-700">{labels.discreet}</p>
      ) : (
        <label htmlFor="sv_note" className="flex flex-col gap-2">
          <span className={legend}>{labels.note}<span className="ml-1.5 text-body-sm font-normal text-neutral-600">({labels.optional})</span></span>
          <textarea id="sv_note" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} className={`${box} py-3`} />
        </label>
      )}

      {message && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-body-sm font-semibold text-danger-ink">{message.text}</p>}
      <Button type="submit" disabled={busy} className="min-h-14 w-full text-body">{busy ? labels.sending : labels.send}</Button>
    </form>
  );
}

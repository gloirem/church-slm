"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { fold } from "@/modules/interviews/people";
import { saveCall } from "./actions";
import type { CallReminder } from "./model";
import { readPhrase, whoIs } from "./phrase";
import { VoiceBox, type VoiceLabels } from "./voice-box";

export interface Contact { id: string; name: string; phone: string }
export interface CallLabels { name: string; namePlaceholder: string; phone: string; reason: string; reasonPlaceholder: string; reasons: string[]; when: string; today: string; tomorrow: string; time: string; optional: string; add: string; save: string; pick: string; check: string; manual: string; voice: VoiceLabels }

const CHIP = "min-h-10 rounded-full border-[1.5px] px-4 text-body-sm font-semibold";
const chip = (on: boolean) => cn(CHIP, on ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50");
const fill = (on: boolean) => (on ? { background: "var(--button-fill)" } : undefined);

/** Someone to call back, written in a few seconds: the name is enough. */
export function CallForm({ call, contacts, today, tomorrow, timeZone, language, labels, formLabels }: { call?: CallReminder; contacts: Contact[]; today: string; tomorrow: string; timeZone: string; language: string; labels: CallLabels; formLabels: ActionFormLabels }) {
  const id = call?.id ?? "new";
  const box = useRef<HTMLDivElement>(null);
  const start = { name: call?.name ?? "", phone: call?.phone ?? "", reason: call?.reason ?? "", day: call?.call_on ?? today, person: call?.person_id ?? "", time: call?.call_at?.slice(0, 5) ?? "" };
  const [heard, setHeard] = useState(false);
  const [opened, setOpened] = useState(Boolean(call));
  const [value, setValue] = useState(start);
  const set = (change: Partial<typeof start>) => setValue((now) => ({ ...now, ...change }));
  useEffect(() => {
    // The form empties itself after a new line is saved.
    if (call) return;
    const form = box.current?.closest("form");
    const clear = () => { setValue({ name: "", phone: "", reason: "", day: today, person: "", time: "" }); setHeard(false); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, [call, today, opened]);
  function hear(sentence: string) {
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date());
    const said = readPhrase(sentence, today, clock, { prayer: labels.reasons[0], advice: labels.reasons[1], visit: labels.reasons[2], news: labels.reasons[3] });
    const contact = whoIs(said.name, contacts);
    setValue({ name: contact?.name ?? said.name, person: contact?.id ?? "", phone: said.phone || contact?.phone || "", reason: said.reason, day: said.day, time: said.time });
    setHeard(true);
    setOpened(true);
  }
  const words = fold(value.name).split(" ").filter(Boolean);
  const found = value.person || fold(value.name).length < 2 ? [] : contacts.filter((contact) => words.every((word) => fold(contact.name).includes(word))).slice(0, 5);
  const form = (
    <ActionForm action={saveCall.bind(null, call?.id ?? null)} labels={formLabels} submitLabel={call ? labels.save : labels.add} connected resetOnSuccess={!call}>
      <div ref={box} className="flex flex-col gap-4">
        {heard && <Notice tone="pending">{labels.check}</Notice>}
        <input type="hidden" name="person_id" value={value.person} />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Input id={`call_name_${id}`} name="name" label={labels.name} placeholder={labels.namePlaceholder} value={value.name} onChange={(event) => set({ name: event.target.value, person: "" })} maxLength={160} autoComplete="off" required />
            {found.length > 0 && (
              <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200" aria-label={labels.pick}>
                {found.map((contact) => (
                  <li key={contact.id}>
                    <button type="button" onClick={() => set({ name: contact.name, person: contact.id, phone: contact.phone || value.phone })} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-body-sm font-medium text-neutral-900 hover:bg-neutral-50">
                      <span className="min-w-0">{contact.name}</span>
                      <span className="shrink-0 text-caption text-neutral-600">{contact.phone}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Input id={`call_phone_${id}`} name="phone" type="tel" inputMode="tel" label={labels.phone} optionalLabel={labels.optional} value={value.phone} onChange={(event) => set({ phone: event.target.value })} maxLength={40} autoComplete="off" />
        </div>
        <div className="flex flex-col gap-2">
          <Input id={`call_reason_${id}`} name="reason" label={labels.reason} placeholder={labels.reasonPlaceholder} optionalLabel={labels.optional} value={value.reason} onChange={(event) => set({ reason: event.target.value })} maxLength={300} autoComplete="off" />
          <div className="flex flex-wrap gap-1.5">
            {labels.reasons.map((reason) => {
              const on = fold(value.reason) === fold(reason);
              return <button key={reason} type="button" aria-pressed={on} onClick={() => set({ reason: on ? "" : reason })} className={chip(on)} style={fill(on)}>{reason}</button>;
            })}
          </div>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Input id={`call_on_${id}`} name="call_on" type="date" label={labels.when} value={value.day} onChange={(event) => set({ day: event.target.value })} required />
            <div className="flex flex-wrap gap-1.5">
              {([[today, labels.today], [tomorrow, labels.tomorrow]] as const).map(([day, label]) => (
                <button key={day} type="button" aria-pressed={value.day === day} onClick={() => set({ day })} className={chip(value.day === day)} style={fill(value.day === day)}>{label}</button>
              ))}
            </div>
          </div>
          <Input id={`call_at_${id}`} name="call_at" type="time" label={labels.time} optionalLabel={labels.optional} value={value.time} onChange={(event) => set({ time: event.target.value })} />
        </div>
      </div>
    </ActionForm>
  );
  if (call) return form;
  return (
    <div className="flex flex-col gap-4">
      <VoiceBox labels={labels.voice} language={language} onSentence={hear} />
      {opened ? form : <button type="button" onClick={() => setOpened(true)} className={buttonClasses("secondary", "w-full sm:w-auto sm:self-start")}>{labels.manual}</button>}
    </div>
  );
}

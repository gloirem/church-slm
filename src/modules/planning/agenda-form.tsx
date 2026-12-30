"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { addCalendarEntry } from "./actions";
import { overlaps, type Taken } from "./model";
import { hourAfter, readAppointment } from "./phrase";
import { VoiceBox, type VoiceLabels } from "./voice-box";

export interface AgendaLabels { what: string; whatExample: string; date: string; today: string; tomorrow: string; from: string; to: string; kind: string; place: string; optional: string; privately: string; add: string; manual: string; check: string; noHour: string; noTitle: string; taken: string; far: string; voice: VoiceLabels }

const PILL = "min-h-10 rounded-full border-[1.5px] border-neutral-300 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-800";

/** An appointment said in one sentence, or written: what was understood is shown to be checked before anything is saved. */
export function AgendaForm({ owner, mine, kinds, taken, today, tomorrow, lastDay, timeZone, language, labels, formLabels }: { owner: string; mine: boolean; kinds: { value: string; text: string }[]; taken: Taken[]; today: string; tomorrow: string; lastDay: string; timeZone: string; language: string; labels: AgendaLabels; formLabels: ActionFormLabels }) {
  const box = useRef<HTMLDivElement>(null);
  const empty = { title: "", day: today, from: "", to: "", kind: "meeting", place: "", hidden: false };
  const [value, setValue] = useState(empty);
  const [heard, setHeard] = useState(false);
  const [opened, setOpened] = useState(false);
  const set = (change: Partial<typeof empty>) => setValue((now) => ({ ...now, ...change }));
  useEffect(() => {
    // The form empties itself after a new line is saved.
    const form = box.current?.closest("form");
    const clear = () => { setValue({ title: "", day: today, from: "", to: "", kind: "meeting", place: "", hidden: false }); setHeard(false); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, [today, opened]);
  function hear(sentence: string) {
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date());
    const said = readAppointment(sentence, today, clock);
    setValue({ title: said.title, day: said.day, from: said.from, to: said.to, kind: said.kind, place: said.place, hidden: mine && said.isPrivate });
    setHeard(true);
    setOpened(true);
  }
  const already = overlaps(taken, value.day, value.from, value.to);
  const missing = heard ? [!value.title && labels.noTitle, !value.from && labels.noHour].filter(Boolean).join(" ") : "";
  return (
    <div className="flex flex-col gap-4">
      <VoiceBox labels={labels.voice} language={language} onSentence={hear} />
      {opened ? (
        <ActionForm action={addCalendarEntry} labels={formLabels} submitLabel={labels.add} connected resetOnSuccess>
          <div ref={box} className="flex flex-col gap-4">
            {heard && <Notice tone="pending">{labels.check}{missing && <strong className="block">{missing}</strong>}</Notice>}
            <input type="hidden" name="owner" value={owner} />
            <input type="hidden" name="kind" value={value.kind} />
            <Input id={`et_${owner}`} name="title" label={labels.what} placeholder={labels.whatExample} value={value.title} onChange={(event) => set({ title: event.target.value })} maxLength={160} autoComplete="off" required />
            <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-4">
              <div className="col-span-2 flex flex-col gap-2">
                <Input id={`ed_${owner}`} name="date" type="date" label={labels.date} value={value.day} onChange={(event) => set({ day: event.target.value })} required />
                <div className="flex flex-wrap gap-1.5">
                  {([[today, labels.today], [tomorrow, labels.tomorrow]] as const).map(([day, text]) => <button key={day} type="button" aria-pressed={value.day === day} onClick={() => set({ day })} className={PILL}>{text}</button>)}
                </div>
              </div>
              <Input id={`ef_${owner}`} name="from" type="time" label={labels.from} value={value.from} onChange={(event) => set({ from: event.target.value, to: !value.to || value.to === hourAfter(value.from) ? hourAfter(event.target.value) : value.to })} required />
              <Input id={`eo_${owner}`} name="to" type="time" label={labels.to} value={value.to} onChange={(event) => set({ to: event.target.value })} required />
            </div>
            {already.length > 0 && <Notice tone="pending" title={labels.taken}>{already.map((one) => one.text).join(" · ")}</Notice>}
            {value.day > lastDay && <Notice tone="info">{labels.far}</Notice>}
            <div role="group" aria-label={labels.kind} className="flex flex-wrap gap-1.5">
              {kinds.map((kind) => <button key={kind.value} type="button" aria-pressed={value.kind === kind.value} onClick={() => set({ kind: kind.value })} className={PILL}>{kind.text}</button>)}
            </div>
            <Input id={`ep_${owner}`} name="place" label={labels.place} optionalLabel={labels.optional} value={value.place} onChange={(event) => set({ place: event.target.value })} maxLength={200} autoComplete="off" />
            {mine && (
              <label className="flex min-h-11 items-center gap-2.5 text-body-sm text-neutral-900">
                <input type="checkbox" name="visibility" value="private" checked={value.hidden} onChange={(event) => set({ hidden: event.target.checked })} className="size-5 shrink-0" />
                <span>{labels.privately}</span>
              </label>
            )}
          </div>
        </ActionForm>
      ) : <button type="button" onClick={() => setOpened(true)} className={buttonClasses("secondary", "w-full sm:w-auto sm:self-start")}>{labels.manual}</button>}
    </div>
  );
}

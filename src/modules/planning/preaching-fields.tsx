"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { Input } from "@/components/ui/field";
import { fold } from "@/modules/interviews/people";

const PILL = "flex min-h-10 items-center rounded-full border-[1.5px] border-neutral-300 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-800";

/** Empties what is kept here when the form around it empties itself after saving. */
function useClear(clear: () => void) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = box.current?.closest("form");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  });
  return box;
}

/** A day: one press on a coming Sunday, or any other date. */
export function DayField({ id, name, label, other, days }: { id: string; name: string; label: string; other: string; days: { day: string; text: string }[] }) {
  const [day, setDay] = useState(days[0]?.day ?? "");
  const box = useClear(() => setDay(days[0]?.day ?? ""));
  return (
    <div ref={box} className="flex flex-col gap-2">
      <p id={`${id}-label`} className="text-body-sm font-semibold text-neutral-900">{label}</p>
      <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap items-center gap-1.5">
        {days.map((one) => <button key={one.day} type="button" aria-pressed={one.day === day} onClick={() => setDay(one.day)} className={PILL}>{one.text}</button>)}
        <input id={id} name={name} type="date" aria-label={other} value={day} onChange={(event) => setDay(event.target.value)} required className="min-h-10 rounded-full border-[1.5px] border-neutral-300 bg-neutral-0 px-4 text-body-sm text-neutral-900" />
      </div>
    </div>
  );
}

export interface Preacher { id: string; name: string; guest: boolean }

/** Who preaches: a member, a guest already known, or a new name that joins the guests by itself. */
export function PreacherField({ people, usual, labels }: { people: Preacher[]; usual: string[]; labels: { label: string; optional: string; placeholder: string; fresh: string; guest: string; pick: string } }) {
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<Preacher | null>(null);
  const box = useClear(() => { setTyped(""); setChosen(null); });
  const words = fold(typed).split(" ").filter(Boolean);
  const found = chosen || fold(typed).length < 2 ? [] : people.filter((one) => words.every((word) => fold(one.name).includes(word))).slice(0, 5);
  const known = usual.map((id) => people.find((one) => one.id === id)).filter((one): one is Preacher => Boolean(one));
  const take = (one: Preacher | null) => { setChosen(one); setTyped(one?.name ?? ""); };
  return (
    <div ref={box} className="flex flex-col gap-2">
      <input type="hidden" name="preacher_person_id" value={chosen && !chosen.guest ? chosen.id : ""} />
      <input type="hidden" name="guest_speaker_id" value={chosen?.guest ? chosen.id : ""} />
      <Input id="preacher_name" name="preacher_name" label={labels.label} optionalLabel={labels.optional} placeholder={labels.placeholder} value={typed} onChange={(event) => { setTyped(event.target.value); setChosen(null); }} maxLength={160} autoComplete="off" />
      {known.length > 0 && <div className="flex flex-wrap gap-1.5">{known.map((one) => <button key={one.id} type="button" aria-pressed={chosen?.id === one.id} onClick={() => take(chosen?.id === one.id ? null : one)} className={PILL}>{one.name}</button>)}</div>}
      {found.length > 0 && (
        <ul aria-label={labels.pick} className="divide-y divide-neutral-200 rounded-xl border border-neutral-200">
          {found.map((one) => (
            <li key={one.id}><button type="button" onClick={() => take(one)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-body-sm font-medium text-neutral-900 hover:bg-neutral-50">{one.name}{one.guest && <span className="text-caption text-neutral-600">{labels.guest}</span>}</button></li>
          ))}
        </ul>
      )}
      {!chosen && fold(typed).length > 1 && found.length === 0 && <p role="status" className="text-body-sm text-neutral-600">{labels.fresh}</p>}
    </div>
  );
}

/** Two big answers, and the fields that belong to the one chosen. */
export function DirectionField({ label, options, only }: { label: string; options: { value: string; text: string }[]; only: Record<string, ReactNode> }) {
  const [value, setValue] = useState(options[0].value);
  const box = useClear(() => setValue(options[0].value));
  return (
    <div ref={box} className="flex flex-col gap-4">
      <input type="hidden" name="direction" value={value} />
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((one) => <button key={one.value} type="button" aria-pressed={one.value === value} onClick={() => setValue(one.value)} className={cn(PILL, "min-h-11")}>{one.text}</button>)}
      </div>
      {only[value]}
    </div>
  );
}

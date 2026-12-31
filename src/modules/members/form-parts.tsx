"use client";

import { useState } from "react";

const BOX = "min-h-11 min-w-0 rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900";

/** A date in three lists: day, month, year. A date begun and not finished is refused, never dropped in silence. */
export function DateField({ id, label, helper, value = "", today, words, months }: { id: string; label: string; helper?: string; value?: string; today: string; words: { day: string; month: string; year: string }; months: string[] }) {
  const [[year, month, day], setParts] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-") : ["", "", ""]) as [string, string, string]);
  const last = Number(today.slice(0, 4));
  const first = Math.min(1900, Number(year) || 1900);
  const two = (index: number) => String(index + 1).padStart(2, "0");
  const joined = !year && !month && !day ? "" : year && month && day ? `${year}-${month}-${day}` : "incomplete";
  return (
    <div data-label={label} role="group" aria-labelledby={`${id}-label`} className="flex min-w-0 flex-col gap-1.5">
      <span id={`${id}-label`} className="text-body-sm font-semibold text-neutral-900">{label}</span>
      <input type="hidden" id={id} name={id} value={joined} />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.15fr)] gap-2">
        <select aria-label={words.day} value={day} onChange={(event) => setParts([year, month, event.target.value])} className={BOX}><option value="">{words.day}</option>{Array.from({ length: 31 }, (_, index) => <option key={index} value={two(index)}>{index + 1}</option>)}</select>
        <select aria-label={words.month} value={month} onChange={(event) => setParts([year, event.target.value, day])} className={BOX}><option value="">{words.month}</option>{months.map((name, index) => <option key={name} value={two(index)}>{name}</option>)}</select>
        <select aria-label={words.year} value={year} onChange={(event) => setParts([event.target.value, month, day])} className={BOX}><option value="">{words.year}</option>{Array.from({ length: last - first + 1 }, (_, index) => String(last - index)).map((item) => <option key={item} value={item}>{item}</option>)}</select>
      </div>
      {helper && <p className="text-body-sm text-neutral-600">{helper}</p>}
    </div>
  );
}

/** Two or three answers side by side. */
export function PickField({ id, label, options, value: first = "" }: { id: string; label: string; options: { value: string; text: string }[]; value?: string }) {
  const [value, setValue] = useState(first);
  return (
    <fieldset data-label={label} className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-body-sm font-semibold text-neutral-900">{label}</legend>
      <input type="hidden" id={id} name={id} value={value} />
      <div className="flex flex-wrap gap-2.5">
        {options.map((option) => (
          <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-neutral-500 bg-neutral-0 px-4 text-body font-medium text-neutral-900">
            <input type="radio" name={`${id}_pick`} checked={value === option.value} onChange={() => setValue(option.value)} className="size-5 shrink-0 accent-(--brand-primary)" />
            {option.text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Marks a refused field, opens the part that hides it, and gives the name the person reads. */
export function markField(form: HTMLFormElement, name: string): string {
  const control = form.elements.namedItem(name);
  const input = control instanceof RadioNodeList ? control[0] : control;
  if (!(input instanceof HTMLElement)) return "";
  input.setAttribute("aria-invalid", "true");
  const hidden = input.closest("details");
  if (hidden) hidden.open = true;
  const label = input.closest<HTMLElement>("[data-label]")?.dataset.label ?? ("labels" in input ? (input as HTMLInputElement).labels?.[0]?.textContent : null) ?? "";
  return label.replace(/\s*\*\s*$/, "").trim();
}

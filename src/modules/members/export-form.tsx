"use client";

import { useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const MEMORY = "church-os:export-columns";

function remembered(available: Set<string>): string[] | null {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(MEMORY) ?? "null");
    const keys = Array.isArray(saved) ? saved.filter((key): key is string => typeof key === "string" && available.has(key)) : [];
    return keys.length > 0 ? keys : null;
  } catch {
    return null;
  }
}

export interface ExportFormLabels {
  presets: string;
  all: string;
  nothing: string;
  last: string;
  chosen: string;
  download: string;
  none: string;
}

/** Tick the columns, download the file. The browser follows a plain link, so it works like any other download. */
export function ExportForm({
  action,
  filters,
  groups,
  presets,
  labels,
}: {
  action: string;
  /** Current filters of the register, sent along unchanged. */
  filters: [string, string][];
  groups: { key: string; label: string; columns: { key: string; label: string }[] }[];
  presets: { key: string; label: string; columns: string[] }[];
  labels: ExportFormLabels;
}) {
  const all = groups.flatMap((group) => group.columns.map((column) => column.key));
  const [chosen, setChosen] = useState<Set<string>>(new Set(presets[0]?.columns ?? all));
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (!next.delete(key)) next.add(key);
    setChosen(next);
  };
  const quick = "inline-flex min-h-11 items-center rounded-full border border-neutral-300 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-900 hover:bg-brand-soft hover:text-brand";
  return (
    <form
      method="get"
      action={action}
      className="flex flex-col gap-6"
      onSubmit={() => {
        try {
          window.localStorage.setItem(MEMORY, JSON.stringify([...chosen]));
        } catch {
          // Private browsing: the choice is simply not remembered.
        }
      }}
    >
      {filters.map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className="flex flex-col gap-2">
        <p className="text-body-sm font-semibold text-neutral-900">{labels.presets}</p>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <button key={preset.key} type="button" className={quick} onClick={() => setChosen(new Set(preset.columns))}>{preset.label}</button>
          ))}
          <button type="button" className={quick} onClick={() => setChosen(new Set(remembered(new Set(all)) ?? chosen))}>{labels.last}</button>
          <button type="button" className={quick} onClick={() => setChosen(new Set(all))}>{labels.all}</button>
          <button type="button" className={quick} onClick={() => setChosen(new Set())}>{labels.nothing}</button>
        </div>
      </div>
      {groups.map((group) => (
        <fieldset key={group.key} className="min-w-0 border-t border-neutral-200 pt-4">
          <legend className="float-left mb-2 w-full text-body font-semibold text-neutral-900">{group.label}</legend>
          <div className="clear-left grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.columns.map((column) => (
              <label key={column.key} className="flex min-h-11 cursor-pointer items-center gap-3 text-body-sm font-medium text-neutral-900">
                <input type="checkbox" name="col" value={column.key} checked={chosen.has(column.key)} onChange={() => toggle(column.key)} className="size-5 shrink-0 accent-(--brand-primary)" />
                {column.label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="sticky bottom-20 flex flex-wrap items-center gap-4 rounded-2xl border border-neutral-200 bg-neutral-0 p-3 md:bottom-4">
        <button type="submit" disabled={chosen.size === 0} className={buttonClasses("primary")}>
          <Icon name="file" className="size-4" />
          {labels.download}
        </button>
        <p className="text-body-sm text-neutral-600" role="status">{chosen.size === 0 ? labels.none : `${labels.chosen} ${chosen.size}`}</p>
      </div>
    </form>
  );
}

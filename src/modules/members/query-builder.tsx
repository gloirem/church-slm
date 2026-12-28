"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { CRITERIA_GROUPS, kindOf, OPERATORS, takesNoValue, type Condition, type CriterionKey, type Operator, type PeopleQuery } from "./people";

export interface BuilderLabels {
  every: string;
  oneOf: string;
  caseTitle: string;
  add: string;
  addInCase: string;
  addCase: string;
  clear: string;
  remove: string;
  removeCase: string;
  criterion: string;
  condition: string;
  value: string;
  second: string;
  and: string;
  years: string;
  text: string;
  working: string;
  groups: Record<string, string>;
  criteria: Record<string, string>;
  operators: Record<string, string>;
}
const BOX = "h-11 min-w-0 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-body-sm text-neutral-900";

type Options = Record<string, { value: string; label: string }[]>;

/** The first question asked about a criterion that was just chosen. */
function fresh(key: CriterionKey, options: Options): Condition {
  const op = OPERATORS[kindOf(key)][0] as Operator;
  return { f: key, op, v: options[key]?.[0]?.value ?? (kindOf(key) === "number" ? "18" : "") };
}

function ConditionRow({ condition, set, options, labels }: { condition: Condition; set: (next: Condition | null, wait?: number) => void; options: Options; labels: BuilderLabels }) {
  const kind = kindOf(condition.f);
  const choices = options[condition.f] ?? [];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={labels.criterion} value={condition.f} onChange={(event) => set(fresh(event.target.value as CriterionKey, options))} className={`${BOX} flex-1 basis-44`}>
        {CRITERIA_GROUPS.map(([group, keys]) => (
          <optgroup key={group} label={labels.groups[group]}>
            {keys.map((item) => (
              <option key={item} value={item}>{labels.criteria[item]}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <button type="button" onClick={() => set(null)} aria-label={`${labels.remove} : ${labels.criteria[condition.f]}`} title={labels.remove} className="flex size-11 sm:order-last shrink-0 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-danger">
        <Icon name="close" className="size-4" />
      </button>
      <select aria-label={labels.condition} value={condition.op} onChange={(event) => set({ ...condition, op: event.target.value as Operator })} className={`${BOX} basis-32`}>
        {OPERATORS[kind].map((op) => (
          <option key={op} value={op}>{labels.operators[`${kind}_${op}`]}</option>
        ))}
      </select>
      {!takesNoValue(condition.op) &&
        (kind === "enum" || kind === "multi" ? (
          <select aria-label={labels.value} value={condition.v ?? ""} onChange={(event) => set({ ...condition, v: event.target.value })} className={`${BOX} flex-1 basis-40`}>
            {!choices.some((choice) => choice.value === condition.v) && <option value={condition.v ?? ""}>{condition.v || "—"}</option>}
            {choices.map((choice) => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
          </select>
        ) : (
          <span className="flex flex-1 basis-40 items-center gap-2">
            <input
              aria-label={labels.value}
              value={condition.v ?? ""}
              inputMode={kind === "number" ? "numeric" : undefined}
              placeholder={kind === "text" ? labels.text : undefined}
              maxLength={120}
              onChange={(event) => set({ ...condition, v: kind === "number" ? event.target.value.replace(/\D/g, "").slice(0, 4) : event.target.value }, 450)}
              className={`${BOX} ${kind === "number" ? "w-20" : "w-full"}`}
            />
            {condition.op === "between" && (
              <>
                <span className="text-body-sm text-neutral-700">{labels.and}</span>
                <input aria-label={labels.second} value={condition.w ?? ""} inputMode="numeric" onChange={(event) => set({ ...condition, w: event.target.value.replace(/\D/g, "").slice(0, 4) }, 450)} className={`${BOX} w-20`} />
              </>
            )}
            {condition.f === "age" && <span className="text-body-sm text-neutral-700">{labels.years}</span>}
          </span>
        ))}
    </div>
  );
}

/** The criteria of an extraction: all of the first ones, and at least one of the cases. The list follows each change. */
export function QueryBuilder({ query, options, labels }: { query: PeopleQuery; options: Options; labels: BuilderLabels }) {
  const router = useRouter();
  const { locale } = useAppPath();
  const [draft, setDraft] = useState(query);
  const [shown, setShown] = useState(query);
  /** The last request sent from here: its answer must not undo what is being typed meanwhile. */
  const [sent, setSent] = useState("");
  const [pending, start] = useTransition();
  const timer = useRef<number | undefined>(undefined);
  // A model, a saved filter or a quick filter was pressed: show its criteria.
  if (JSON.stringify(shown) !== JSON.stringify(query)) {
    setShown(query);
    if (JSON.stringify(query) !== sent) setDraft(query);
  }

  function change(next: PeopleQuery, wait = 0) {
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setSent(JSON.stringify(next));
      start(() => router.replace(localizePath(locale, `/app/members/extractions?q=${encodeURIComponent(JSON.stringify(next))}`), { scroll: false }));
    }, wait);
  }
  const inBase = (index: number, condition: Condition | null, wait?: number) =>
    change({ ...draft, base: condition ? draft.base.map((row, at) => (at === index ? condition : row)) : draft.base.filter((_, at) => at !== index) }, wait);
  const inCase = (group: number, index: number, condition: Condition | null, wait?: number) =>
    change(
      { ...draft, groups: draft.groups.map((rows, at) => (at !== group ? rows : condition ? rows.map((row, place) => (place === index ? condition : row)) : rows.filter((_, place) => place !== index))).filter((rows) => rows.length > 0) },
      wait,
    );

  const small = buttonClasses("secondary", "min-h-10 px-3 py-1.5 text-body-sm");

  return (
    <div className="flex flex-col gap-5" aria-busy={pending}>
      <div className="flex flex-col gap-3">
        <p className="text-body-sm font-semibold text-neutral-900">{labels.every}</p>
        {draft.base.map((condition, index) => <ConditionRow key={index} condition={condition} set={(next, wait) => inBase(index, next, wait)} options={options} labels={labels} />)}
        <div>
          <button type="button" className={small} disabled={draft.base.length >= 30} onClick={() => change({ ...draft, base: [...draft.base, fresh("age", options)] })}>
            <Icon name="plus" className="size-4" />
            {labels.add}
          </button>
        </div>
      </div>
      {draft.groups.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-body-sm font-semibold text-neutral-900">{labels.oneOf}</p>
          {draft.groups.map((rows, group) => (
            <div key={group} className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <p className="flex items-center justify-between gap-2 text-body-sm font-medium text-neutral-800">
                {labels.caseTitle.replace("{n}", String(group + 1))}
                <button type="button" onClick={() => change({ ...draft, groups: draft.groups.filter((_, at) => at !== group) })} className="min-h-9 px-2 text-body-sm font-semibold text-link hover:underline">
                  {labels.removeCase}
                </button>
              </p>
              {rows.map((condition, index) => <ConditionRow key={index} condition={condition} set={(next, wait) => inCase(group, index, next, wait)} options={options} labels={labels} />)}
              <div>
                <button type="button" className={small} onClick={() => change({ ...draft, groups: draft.groups.map((list, at) => (at === group ? [...list, fresh("age", options)] : list)) })}>
                  {labels.addInCase}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={small} disabled={draft.groups.length >= 20} onClick={() => change({ ...draft, groups: [...draft.groups, [fresh("etat_civil", options)]] })}>
          {labels.addCase}
        </button>
        {(draft.base.length > 0 || draft.groups.length > 0) && (
          <button type="button" className={buttonClasses("ghost", "min-h-10 px-3 py-1.5 text-body-sm")} onClick={() => change({ base: [], groups: [] })}>
            {labels.clear}
          </button>
        )}
        <span role="status" className="text-caption text-neutral-600">{pending ? labels.working : ""}</span>
      </div>
    </div>
  );
}

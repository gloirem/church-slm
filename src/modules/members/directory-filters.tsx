"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import type { FieldGroup } from "./model";

export interface DirectoryFilterLabels {
  label: string;
  search: string;
  searchPlaceholder: string;
  searchHint: string;
  status: string;
  allStatuses: string;
  branch: string;
  allBranches: string;
  gender: string;
  allGenders: string;
  male: string;
  female: string;
  ageMin: string;
  ageMax: string;
  
  any: string;
  combine: string;
  active: string;
  remove: string;
  groups: Record<"person" | FieldGroup, string>;
  joinedFrom: string;
  joinedTo: string;
  archived: string;
  records: string;
  allRecords: string;
  incomplete: string;
  complete: string;
  department: string;
  allDepartments: string;
  noDepartment: string;
  apply: string;
  more: string;
  reset: string;
  searching: string;
}

export interface DirectoryFilterValues {
  q: string;
  status: string;
  branch: string;
  gender: string;
  agemin: string;
  agemax: string;
  fields: Record<string, string>;
  from: string;
  to: string;
  archived: boolean;
  records: string;
  department: string;
}

export interface FilterField {
  key: string;
  label: string;
  group: FieldGroup;
  /** Answers already given, offered while typing; picked from a list when there are few. */
  answers: { value: string; label: string }[];
}

/** Up to this many different answers, the field is a list to pick from. */
const PICK_FROM = 12;
const GROUPS = ["person", "work", "address", "church", "other"] as const;

/**
 * The register's filters: the list follows what you type (two letters are
 * enough to see every name that starts with them). "Plus de filtres" has one
 * box for each piece of information, and all the filled boxes apply together:
 * profession AND qualification AND quartier… The filters stay in the address,
 * so a list can be bookmarked, shared or exported.
 */
export function DirectoryFilters({
  values,
  statuses,
  branches,
  fields,
  departments,
  active,
  labels,
}: {
  values: DirectoryFilterValues;
  statuses: { value: string; label: string }[];
  branches: { id: string; name: string }[];
  fields: FilterField[];
  departments: { id: string; name: string }[];
  /** Filters in use: the name of the box and what to write on the button that removes it. */
  active: { name: string; label: string }[];
  labels: DirectoryFilterLabels;
}) {
  const router = useRouter();
  const { locale } = useAppPath();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(active.some((filter) => !["q", "status", "branch"].includes(filter.name)));

  function go() {
    if (!form.current) return;
    window.clearTimeout(timer.current);
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form.current)) {
      if (typeof value === "string" && value.trim() !== "") params.set(key, value.trim());
    }
    const text = params.toString();
    startTransition(() => router.replace(localizePath(locale, text ? `/app/members?${text}` : "/app/members"), { scroll: false }));
  }

  function typed(value: string) {
    window.clearTimeout(timer.current);
    const length = value.trim().length;
    if (length === 1) return; // wait for the second letter
    timer.current = window.setTimeout(go, 300);
  }

  /** Empties one box, or all of them, and refreshes the list. */
  function clear(name?: string) {
    for (const element of Array.from(form.current?.elements ?? [])) {
      if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement) || (name && element.name !== name)) continue;
      if (element instanceof HTMLInputElement && element.type === "checkbox") element.checked = false;
      else element.value = "";
    }
    go();
  }

  const box = (field: FilterField) => {
    const name = `f_${field.key}`;
    const value = values.fields[field.key] ?? "";
    const known = field.answers.some((answer) => `=${answer.value}` === value);
    if (field.answers.length > 0 && field.answers.length <= PICK_FROM && (value === "" || known)) {
      return (
        <Select key={name} id={name} name={name} label={field.label} defaultValue={value} onChange={go}>
          <option value="">{labels.any}</option>
          {field.answers.map((answer) => (
            <option key={answer.value} value={`=${answer.value}`}>{answer.label}</option>
          ))}
        </Select>
      );
    }
    return (
      <div key={name}>
        <Input id={name} name={name} label={field.label} defaultValue={value.replace(/^=/, "")} maxLength={80} autoComplete="off" list={field.answers.length > 0 ? `${name}-answers` : undefined} />
        {field.answers.length > 0 && (
          <datalist id={`${name}-answers`}>
            {field.answers.map((answer) => <option key={answer.value} value={answer.label} />)}
          </datalist>
        )}
      </div>
    );
  };
  const inGroup = (group: (typeof GROUPS)[number]) => fields.filter((field) => (field.group === "family" ? "person" : field.group) === group).map(box);

  return (
    <form
      ref={form}
      role="search"
      aria-label={labels.label}
      onSubmit={(event) => {
        event.preventDefault();
        go();
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid items-end gap-4 md:grid-cols-[2fr_1fr_1fr_auto]">
        <div className="relative">
          <Input
            id="q"
            name="q"
            type="search"
            label={labels.search}
            placeholder={labels.searchPlaceholder}
            helper={labels.searchHint}
            defaultValue={values.q}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => typed(event.target.value)}
          />
          {pending && <span className="absolute top-0 right-0 text-caption text-neutral-500" role="status">{labels.searching}</span>}
        </div>
        <Select id="status" name="status" label={labels.status} defaultValue={values.status} onChange={go}>
          <option value="">{labels.allStatuses}</option>
          {statuses.map((status) => (
            <option key={status.value} value={status.value}>{status.label}</option>
          ))}
        </Select>
        {branches.length > 1 ? (
          <Select id="branch" name="branch" label={labels.branch} defaultValue={values.branch} onChange={go}>
            <option value="">{labels.allBranches}</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.name}</option>
            ))}
          </Select>
        ) : (
          <span className="hidden md:block" />
        )}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={buttonClasses("secondary")}>
          <Icon name="list" className="size-4" />
          {labels.more}
        </button>
      </div>

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={labels.active}>
          {active.map((filter) => (
            <button
              key={filter.name}
              type="button"
              onClick={() => clear(filter.name)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-soft px-4 text-body-sm font-semibold text-brand hover:underline"
            >
              {filter.label}
              <span aria-hidden>✕</span>
              <span className="sr-only">{labels.remove}</span>
            </button>
          ))}
          <button type="button" onClick={() => clear()} className="inline-flex min-h-11 items-center px-2 text-body-sm font-medium text-link underline underline-offset-4">
            {labels.reset}
          </button>
        </div>
      )}

      <div className={open ? "flex flex-col gap-6 border-t border-neutral-200 pt-4" : "hidden"}>
        <p className="text-body-sm text-neutral-600">{labels.combine}</p>
        {GROUPS.map((group) => {
          const boxes = inGroup(group);
          if (boxes.length === 0 && group !== "person" && group !== "church") return null;
          return (
            <fieldset key={group} className="min-w-0">
              <legend className="mb-3 text-body font-semibold text-neutral-900">{labels.groups[group]}</legend>
              <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {group === "person" && (
                  <>
                    <Select id="gender" name="gender" label={labels.gender} defaultValue={values.gender} onChange={go}>
                      <option value="">{labels.allGenders}</option>
                      <option value="male">{labels.male}</option>
                      <option value="female">{labels.female}</option>
                    </Select>
                    <Input id="agemin" name="agemin" type="number" min={0} max={120} inputMode="numeric" label={labels.ageMin} defaultValue={values.agemin} />
                    <Input id="agemax" name="agemax" type="number" min={0} max={120} inputMode="numeric" label={labels.ageMax} defaultValue={values.agemax} />
                  </>
                )}
                {group === "person" && (
                  <Select id="records" name="records" label={labels.records} defaultValue={values.records} onChange={go}>
                    <option value="">{labels.allRecords}</option>
                    <option value="incomplete">{labels.incomplete}</option>
                    <option value="complete">{labels.complete}</option>
                  </Select>
                )}
                {group === "church" && departments.length > 0 && (
                  <Select id="department" name="department" label={labels.department} defaultValue={values.department} onChange={go}>
                    <option value="">{labels.allDepartments}</option>
                    {departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                    <option value="none">{labels.noDepartment}</option>
                  </Select>
                )}
                {boxes}
                {group === "church" && (
                  <>
                    <Input id="from" name="from" type="date" label={labels.joinedFrom} defaultValue={values.from} />
                    <Input id="to" name="to" type="date" label={labels.joinedTo} defaultValue={values.to} />
                    <label htmlFor="archived" className="flex min-h-11 items-center gap-3 text-body-sm font-medium text-neutral-900">
                      <input id="archived" name="archived" type="checkbox" value="1" defaultChecked={values.archived} className="size-5 shrink-0 accent-(--brand-primary)" />
                      {labels.archived}
                    </label>
                  </>
                )}
              </div>
            </fieldset>
          );
        })}
        <button type="submit" className={buttonClasses("primary", "self-start")}>
          <Icon name="search" className="size-4" />
          {labels.apply}
        </button>
      </div>
    </form>
  );
}

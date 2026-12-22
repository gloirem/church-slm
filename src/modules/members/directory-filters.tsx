"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";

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
  field: string;
  fieldValue: string;
  fieldPlaceholder: string;
  joinedFrom: string;
  joinedTo: string;
  archived: string;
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
  field: string;
  value: string;
  from: string;
  to: string;
  archived: boolean;
}

/**
 * The register's filters, as in SLM App 7.5: the list follows what you type
 * (two letters are enough to see every name that starts with them), and you can
 * narrow by gender, age, profession, qualification, studies… The filters stay
 * in the address, so a list can be bookmarked or shared.
 */
export function DirectoryFilters({
  values,
  statuses,
  branches,
  fields,
  choices = {},
  anyChoice = "—",
  labels,
  filtered,
}: {
  values: DirectoryFilterValues;
  statuses: { value: string; label: string }[];
  branches: { id: string; name: string }[];
  fields: { key: string; label: string }[];
  /** Fields answered from a list: the value is picked, not typed. */
  choices?: Record<string, { value: string; label: string }[]>;
  anyChoice?: string;
  labels: DirectoryFilterLabels;
  filtered: boolean;
}) {
  const router = useRouter();
  const { locale } = useAppPath();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const [field, setField] = useState(values.field || fields[0]?.key || "");
  const fieldChoices = choices[field];
  const [open, setOpen] = useState(Boolean(values.gender || values.agemin || values.agemax || values.value || values.from || values.to || values.archived));

  function go() {
    if (!form.current) return;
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

      <div className={open ? "grid items-end gap-4 md:grid-cols-4" : "hidden"}>
        <Select id="gender" name="gender" label={labels.gender} defaultValue={values.gender}>
          <option value="">{labels.allGenders}</option>
          <option value="male">{labels.male}</option>
          <option value="female">{labels.female}</option>
        </Select>
        <Input id="agemin" name="agemin" type="number" min={0} max={120} inputMode="numeric" label={labels.ageMin} defaultValue={values.agemin} />
        <Input id="agemax" name="agemax" type="number" min={0} max={120} inputMode="numeric" label={labels.ageMax} defaultValue={values.agemax} />
        <span className="hidden md:block" />
        <Select id="field" name="field" label={labels.field} value={field} onChange={(event) => setField(event.target.value)}>
          {fields.map((option) => (
            <option key={option.key} value={option.key}>{option.label}</option>
          ))}
        </Select>
        {fieldChoices ? (
          <Select key={field} id="value" name="value" label={labels.fieldValue} defaultValue={field === values.field ? values.value : ""} onChange={go}>
            <option value="">{anyChoice}</option>
            {fieldChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
          </Select>
        ) : (
          <Input key={field} id="value" name="value" label={labels.fieldValue} placeholder={labels.fieldPlaceholder} defaultValue={field === values.field ? values.value : ""} maxLength={60} />
        )}
        <Input id="from" name="from" type="date" label={labels.joinedFrom} defaultValue={values.from} />
        <Input id="to" name="to" type="date" label={labels.joinedTo} defaultValue={values.to} />
        <label htmlFor="archived" className="flex min-h-11 items-center gap-3 text-body-sm font-medium text-neutral-900 md:col-span-2">
          <input id="archived" name="archived" type="checkbox" value="1" defaultChecked={values.archived} className="size-5 shrink-0 accent-(--brand-primary)" />
          {labels.archived}
        </label>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2 md:justify-end">
          {filtered && (
            <button
              type="button"
              onClick={() => {
                for (const element of Array.from(form.current?.elements ?? [])) {
                  if (element instanceof HTMLInputElement) {
                    if (element.type === "checkbox") element.checked = false;
                    else element.value = "";
                  } else if (element instanceof HTMLSelectElement && element.name !== "field") element.value = "";
                }
                startTransition(() => router.replace(localizePath(locale, "/app/members"), { scroll: false }));
              }}
              className="text-body-sm font-medium text-link underline underline-offset-4"
            >
              {labels.reset}
            </button>
          )}
          <button type="submit" className={buttonClasses("primary")}>
            <Icon name="search" className="size-4" />
            {labels.apply}
          </button>
        </div>
      </div>
    </form>
  );
}

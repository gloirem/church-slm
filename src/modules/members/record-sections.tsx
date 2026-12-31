"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { DateField } from "./form-parts";
import { PhoneField } from "./place-fields";
import { fieldName, FORM_LISTS, MARRIED, type FormField } from "./record-fields";

export type FormWords = Record<
  | "optional" | "choose" | "spouse" | "spouseHelper" | "spouseLast" | "spouseOther" | "spouseFirst" | "spouseOnFile" | "marriedOn" | "marriedOnHelper" | "childrenCountHelper" | "children" | "childrenHelper"
  | "childrenOnFile" | "childLast" | "childOther" | "childFirst" | "childGender" | "childBorn" | "girl" | "boy" | "child" | "household" | "householdNone" | "householdHelper" | "baptizedOn"
  | "departmentDuty",
  string
>;

/** One of the church's fields: a list where the earlier form had one, otherwise a box that suggests answers already given. */
export function ChurchField({ field, value, words, helper, onChange, required = false }: { field: FormField; value: string; words: Pick<FormWords, "optional" | "choose">; helper?: string; onChange?: (value: string) => void; required?: boolean }) {
  const id = fieldName(field.key);
  const list = field.type === "choice" ? field.options : FORM_LISTS[field.key];
  if (list) {
    // An older answer that is not in the list stays as it is until somebody changes it.
    const options = value && !list.includes(value) ? [value, ...list] : list;
    return (
      <Select id={id} name={id} label={field.label} helper={helper} optionalLabel={words.optional} defaultValue={value} onChange={onChange && ((event) => onChange(event.target.value))}>
        <option value="">{words.choose}</option>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </Select>
    );
  }
  const known = [...new Set(field.answers)].slice(0, 200);
  const free = field.type === "text" && known.length > 0;
  return (
    <>
      <Input
        id={id}
        name={id}
        type={field.type === "date" ? "date" : field.key.startsWith("tel_") ? "tel" : "text"}
        inputMode={field.type === "number" ? "numeric" : field.key.startsWith("tel_") ? "tel" : undefined}
        label={field.label}
        helper={helper}
        required={required}
        optionalLabel={required ? undefined : words.optional}
        defaultValue={value}
        maxLength={300}
        autoComplete="off"
        list={free ? `${id}-known` : undefined}
      />
      {free && (
        <datalist id={`${id}-known`}>
          {known.map((answer) => (
            <option key={answer} value={answer} />
          ))}
        </datalist>
      )}
    </>
  );
}

/** Marital status and what depends on it, as on the church's form: the spouse and the wedding for a married person, a line for each child announced. */
export function FamilySection({ fields, values, words, marriedOn, today, spouse, childrenOnFile, dates, months }: {
  fields: FormField[]; values: Record<string, string>; words: FormWords; marriedOn: string; today: string; spouse: string | null; childrenOnFile: string[];
  dates: { day: string; month: string; year: string }; months: string[];
}) {
  const [status, setStatus] = useState(values.etat_civil ?? "");
  const [count, setCount] = useState(values.nb_enfants ?? "");
  const field = (key: string) => fields.find((row) => row.key === key);
  const asked = Boolean(field("etat_civil"));
  const married = !asked || status === MARRIED;
  const family = asked && status !== "" && status !== "Célibataire";
  const rows = family && /^\d{1,2}$/.test(count.trim()) ? Math.min(15, Math.max(0, Number(count) - childrenOnFile.length)) : 0;
  const name = (id: string, label: string) => <Input id={id} name={id} label={`${label} *`} required maxLength={80} autoComplete="off" />;
  return (
    <>
      {asked && <ChurchField field={field("etat_civil")!} value={values.etat_civil ?? ""} words={words} onChange={setStatus} />}
      {married && field("type_mariage") && <ChurchField field={field("type_mariage")!} value={values.type_mariage ?? ""} words={words} />}
      {married && asked && (spouse ? (
        <p className="self-center text-body-sm text-neutral-700"><span className="font-semibold">{words.spouse} : </span>{words.spouseOnFile.replace("{name}", spouse)}</p>
      ) : (
        <>
          {name("spouse_last", words.spouseLast)}
          {name("spouse_other", words.spouseOther)}
          {name("spouse_first", words.spouseFirst)}
        </>
      ))}
      {married && asked && field("tel_conjoint") && <PhoneField id={fieldName("tel_conjoint")} label={field("tel_conjoint")!.label} value={values.tel_conjoint ?? ""} />}
      {married ? <DateField id="married_on" label={words.marriedOn} value={marriedOn} today={today} words={dates} months={months} /> : <input type="hidden" name="married_on" value={marriedOn} />}
      {family && field("nb_enfants") && (
        <Input id={fieldName("nb_enfants")} name={fieldName("nb_enfants")} inputMode="numeric" label={`${field("nb_enfants")!.label}${married ? " *" : ""}`} helper={words.childrenCountHelper} required={married} value={count} onChange={(event) => setCount(event.target.value)} maxLength={2} autoComplete="off" />
      )}
      {family && childrenOnFile.length > 0 && <p className="text-body-sm text-neutral-700 md:col-span-2">{words.childrenOnFile.replace("{names}", childrenOnFile.join(", "))}</p>}
      {rows > 0 && (
        <div className="flex flex-col gap-3 md:col-span-2">
          <p className="text-body-sm font-semibold text-neutral-900">{words.children}</p>
          {Array.from({ length: rows }, (_, row) => (
            <fieldset key={row} className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-neutral-300 bg-neutral-50 p-4 md:grid-cols-3">
              <legend className="px-1 text-body-sm font-bold text-neutral-700">{words.child.replace("{number}", String(row + 1))}</legend>
              {name(`child_${row}_last`, words.childLast)}
              <Input id={`child_${row}_other`} name={`child_${row}_other`} label={words.childOther} maxLength={80} autoComplete="off" />
              {name(`child_${row}_first`, words.childFirst)}
              <Select id={`child_${row}_gender`} name={`child_${row}_gender`} label={words.childGender} defaultValue="">
                <option value="">{words.choose}</option>
                <option value="female">{words.girl}</option>
                <option value="male">{words.boy}</option>
              </Select>
              <div className="min-w-0 md:col-span-2"><DateField id={`child_${row}_born`} label={`${words.childBorn} *`} today={today} words={dates} months={months} /></div>
            </fieldset>
          ))}
          <p className="text-body-sm text-neutral-600">{words.childrenHelper}</p>
        </div>
      )}
    </>
  );
}

/** Departments to tick, each with the duty held there. */
export function DepartmentsSection({ departments, words }: { departments: { id: string; name: string; member: boolean; duty: string }[]; words: Pick<FormWords, "departmentDuty"> }) {
  const [ticked, setTicked] = useState(() => new Set(departments.filter((row) => row.member).map((row) => row.id)));
  const tick = (id: string, on: boolean) => setTicked((now) => { const next = new Set(now); if (on) next.add(id); else next.delete(id); return next; });
  return (
    <div className="grid max-h-96 grid-cols-1 gap-x-6 gap-y-1 overflow-y-auto rounded-md border border-neutral-300 bg-neutral-0 p-3 md:grid-cols-2">
      <input type="hidden" name="departments_shown" value="1" />
      {departments.map((row) => (
        <div key={row.id} className="flex min-w-0 items-center gap-3 py-0.5">
          <label htmlFor={`dep_${row.id}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-body-sm font-medium text-neutral-900">
            <input id={`dep_${row.id}`} name={`dep_${row.id}`} type="checkbox" checked={ticked.has(row.id)} onChange={(event) => tick(row.id, event.target.checked)} className="size-5 shrink-0 accent-(--brand-primary)" />
            {row.name}
          </label>
          <input
            name={`dep_duty_${row.id}`}
            aria-label={`${words.departmentDuty} : ${row.name}`}
            placeholder={words.departmentDuty}
            defaultValue={row.duty}
            onChange={(event) => { if (event.target.value.trim()) tick(row.id, true); }}
            maxLength={300}
            autoComplete="off"
            className={`min-h-10 w-36 shrink-0 rounded-md border bg-neutral-0 px-3 text-body-sm text-neutral-900 placeholder:text-neutral-500 ${ticked.has(row.id) ? "border-neutral-500" : "border-neutral-200"}`}
          />
        </div>
      ))}
    </div>
  );
}

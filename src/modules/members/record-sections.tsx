"use client";

import { useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { PhoneField } from "./place-fields";
import { fieldName, FORM_LISTS, MARRIED, type FormField } from "./record-fields";

export type FormWords = Record<
  | "optional" | "choose" | "spouse" | "spouseHelper" | "spouseLast" | "spouseOther" | "spouseFirst" | "spouseOnFile" | "marriedOn" | "marriedOnHelper" | "childrenCountHelper" | "children" | "childrenHelper"
  | "childrenOnFile" | "childLast" | "childOther" | "childFirst" | "childGender" | "childBorn" | "girl" | "boy" | "addChild" | "removeChild" | "household" | "householdNone" | "householdHelper" | "baptizedOn"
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

const GRID = "grid grid-cols-1 gap-5 md:grid-cols-2";

/** Marital status and what depends on it, as on the earlier form: the marriage and the spouse for a married person, the children for whoever has been married. */
export function FamilySection({
  fields,
  values,
  words,
  marriedOn,
  today,
  spouse,
  childrenOnFile,
  households,
  householdId,
}: {
  fields: FormField[];
  values: Record<string, string>;
  words: FormWords;
  marriedOn: string;
  today: string;
  spouse: string | null;
  childrenOnFile: string[];
  households: { id: string; name: string }[];
  householdId: string | null;
}) {
  const [status, setStatus] = useState(values.etat_civil ?? "");
  const [rows, setRows] = useState<number[]>([]);
  const field = (key: string) => fields.find((row) => row.key === key);
  const show = (key: string, helper?: string) => {
    const found = field(key);
    return found && <ChurchField key={key} field={found} value={values[key] ?? ""} words={words} helper={helper} />;
  };
  const asked = Boolean(field("etat_civil"));
  const married = !asked || status === MARRIED;
  const family = asked && status !== "" && status !== "Célibataire";
  const input = (id: string, label: string, type = "text", required = false) => <Input id={id} name={id} label={label} type={type} required={required} max={type === "date" ? today : undefined} maxLength={type === "date" ? undefined : 80} optionalLabel={required ? undefined : words.optional} autoComplete="off" />;

  return (
    <div className="flex flex-col gap-5">
      <div className={GRID}>
        {asked && <ChurchField field={field("etat_civil")!} value={values.etat_civil ?? ""} words={words} onChange={setStatus} />}
        {married && show("type_mariage")}
        {married && <Input id="married_on" name="married_on" type="date" max={today} label={words.marriedOn} helper={words.marriedOnHelper} optionalLabel={words.optional} defaultValue={marriedOn} />}
        {!married && <input type="hidden" name="married_on" value={marriedOn} />}
        {married && asked && field("tel_conjoint") && <PhoneField id={fieldName("tel_conjoint")} label={field("tel_conjoint")!.label} value={values.tel_conjoint ?? ""} />}
      </div>
      {married && asked && (
        <div className="flex flex-col gap-3">
          <p className="text-body font-semibold text-neutral-900">{words.spouse}</p>
          {spouse ? (
            <p className="text-body-sm text-neutral-700">{words.spouseOnFile.replace("{name}", spouse)}</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {input("spouse_last", words.spouseLast, "text", true)}
                {input("spouse_other", words.spouseOther, "text", true)}
                {input("spouse_first", words.spouseFirst, "text", true)}
              </div>
              <p className="text-body-sm text-neutral-600">{words.spouseHelper}</p>
            </>
          )}
        </div>
      )}
      {family && (
        <div className="flex flex-col gap-3">
          <div className={GRID}>{field("nb_enfants") && <ChurchField field={field("nb_enfants")!} value={values.nb_enfants ?? ""} words={words} helper={words.childrenCountHelper} required={married} />}</div>
          <p className="text-body font-semibold text-neutral-900">{words.children}</p>
          {childrenOnFile.length > 0 && <p className="text-body-sm text-neutral-700">{words.childrenOnFile.replace("{names}", childrenOnFile.join(", "))}</p>}
          {rows.map((row) => (
            <div key={row} className="grid grid-cols-1 gap-4 rounded-md border border-neutral-200 p-4 md:grid-cols-3">
              {input(`child_${row}_last`, words.childLast)}
              {input(`child_${row}_other`, words.childOther)}
              <Input id={`child_${row}_first`} name={`child_${row}_first`} label={words.childFirst} maxLength={80} required autoComplete="off" />
              <Select id={`child_${row}_gender`} name={`child_${row}_gender`} label={words.childGender} optionalLabel={words.optional} defaultValue="">
                <option value="">{words.choose}</option>
                <option value="female">{words.girl}</option>
                <option value="male">{words.boy}</option>
              </Select>
              {input(`child_${row}_born`, words.childBorn, "date")}
              <button type="button" onClick={() => setRows(rows.filter((item) => item !== row))} className={buttonClasses("secondary", "self-end justify-self-start")}>
                {words.removeChild}
              </button>
            </div>
          ))}
          <div>
            <button type="button" disabled={rows.length >= 15} onClick={() => setRows([...rows, Math.max(-1, ...rows) + 1])} className={buttonClasses("secondary")}>
              {words.addChild}
            </button>
          </div>
          <p className="text-body-sm text-neutral-600">{words.childrenHelper}</p>
        </div>
      )}
      {households.length > 0 && (
        <div className={GRID}>
          <Select id="household_id" name="household_id" label={words.household} helper={words.householdHelper} optionalLabel={words.optional} defaultValue={householdId ?? ""}>
            <option value="">{words.householdNone}</option>
            {households.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </Select>
        </div>
      )}
    </div>
  );
}

/** Departments to tick, each with the duty held there. */
export function DepartmentsSection({ departments, words }: { departments: { id: string; name: string; member: boolean; duty: string }[]; words: Pick<FormWords, "departmentDuty"> }) {
  const [ticked, setTicked] = useState(() => new Set(departments.filter((row) => row.member).map((row) => row.id)));
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-1 md:grid-cols-2">
      <input type="hidden" name="departments_shown" value="1" />
      {departments.map((row) => (
        <div key={row.id} className="flex flex-col gap-1 py-1">
          <label htmlFor={`dep_${row.id}`} className="flex min-h-11 items-center gap-3 text-body text-neutral-900">
            <input
              id={`dep_${row.id}`}
              name={`dep_${row.id}`}
              type="checkbox"
              defaultChecked={row.member}
              onChange={(event) => {
                const next = new Set(ticked);
                if (event.target.checked) next.add(row.id);
                else next.delete(row.id);
                setTicked(next);
              }}
              className="size-5 shrink-0 accent-(--brand-primary)"
            />
            {row.name}
          </label>
          {ticked.has(row.id) ? (
            <Input id={`dep_duty_${row.id}`} name={`dep_duty_${row.id}`} label={words.departmentDuty} defaultValue={row.duty} maxLength={300} autoComplete="off" />
          ) : (
            <input type="hidden" name={`dep_duty_${row.id}`} value="" />
          )}
        </div>
      ))}
    </div>
  );
}

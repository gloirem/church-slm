/** The member form filled in on the church's website: what travels with the request, and what is written when it is accepted. No I/O here. */
import { fieldName } from "./record-fields";

type Form = Record<string, string>;
const PLAIN = ["other_names", "gender", "date_of_birth", "address", "preferred_locale", "married_on", "joined_on", "first_visit_on", "situation_pro", "profession", "activite", "baptized_on", "spouse_last", "spouse_other", "spouse_first"];

/** The answers worth sending: known names, not empty. A department only when it is ticked. */
export function requestDetails(form: Form, fieldKeys: string[], departmentIds: string[]): Form {
  const known = new Set([...PLAIN, ...fieldKeys.map(fieldName)]);
  const details: Form = {};
  for (const [name, typed] of Object.entries(form)) {
    const value = typed.trim().slice(0, 300);
    const department = /^dep_(?:duty_)?([0-9a-f-]{36})$/.exec(name)?.[1];
    const wanted = department ? departmentIds.includes(department) && form[`dep_${department}`] === "on" : known.has(name) || /^child_\d{1,3}_(last|other|first|gender|born)$/.test(name);
    if (wanted && value) details[name] = value;
  }
  return details;
}

/** The departments ticked, with the duty held in each. */
export const requestDepartments = (details: Form) =>
  Object.keys(details).flatMap((name) => (/^dep_([0-9a-f-]{36})$/.exec(name)?.[1] ?? []) as string[] | string).map((id) => ({ id, duty: details[`dep_duty_${id}`] ?? "" }));

/** For somebody the church already knows: only the answers to what is still blank on the record. */
export function onlyBlanks(details: Form, person: Record<string, unknown>, custom: Record<string, unknown>): Form {
  // An address on file stays whole: its parts are not completed from another one.
  const street = ["cf_avenue", "cf_numero", "cf_reference"];
  const blank = (value: unknown) => value === null || value === undefined || String(value).trim() === "";
  return Object.fromEntries(Object.entries(details).filter(([name]) => (street.includes(name) && !blank(person.address) ? false : name.startsWith("cf_") ? blank(custom[name.slice(3)]) : name in person ? blank(person[name]) : name === "situation_pro" || name === "profession" || name === "activite" ? blank(custom[name]) : true)));
}

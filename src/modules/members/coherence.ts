/** The checks of the church's own member form: names, dates, marriage, children and telephone numbers. No I/O here. */
import { ageOn } from "./age";
import { checkPhone } from "./phone";
import { MARRIED } from "./record-fields";

type Form = Record<string, string>;
export const PHONE_KEYS = ["phone", "cf_tel_conjoint"] as const;
const digits = (value: string | undefined) => (value ?? "").replace(/\D/g, "");

/** Puts the country code and the number together. A number that was already on file and was not touched is kept as it is. */
export function joinPhones(form: Form): { form: Form; problems: Record<string, string> } {
  const next = { ...form };
  const problems: Record<string, string> = {};
  for (const key of PHONE_KEYS) {
    const country = form[`${key}_country`];
    if (country === undefined || form[key] === undefined) continue;
    const { ok, value } = checkPhone(country, form[key]);
    const before = form[`${key}_before`] ?? "";
    if (ok) next[key] = digits(value) === digits(before) ? before : value;
    else if (before && digits(before).endsWith(digits(form[key]))) next[key] = before;
    else problems[key] = "phoneCountry";
  }
  return { form: next, problems };
}

const NAMES = ["last_name", "other_names", "first_name", "spouse_last", "spouse_other", "spouse_first"];
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/**
 * What does not hold together. Names of fields → message keys. `full` is for a
 * church that uses the whole form: the post-nom, the sex and, for a married
 * person, the spouse and the number of children are then asked for.
 */
export function coherenceProblems(form: Form, today: string, full: boolean): Record<string, string> {
  const problems: Record<string, string> = {};
  const add = (key: string, message: string) => (problems[key] ??= message);
  const value = (key: string) => (form[key] ?? "").trim();
  for (const key of NAMES) {
    const name = value(key);
    if (!name) continue;
    if (/\d/.test(name) || /[<>@#$%^*=+{}[\]|\\/~_!?;:"]/.test(name)) add(key, "nameLetters");
    else if (name.length < 2) add(key, "nameShort");
  }
  const born = isDate(value("date_of_birth")) ? value("date_of_birth") : null;
  for (const key of ["date_of_birth", "joined_on", "first_visit_on", "baptized_on", "married_on"]) if (isDate(value(key)) && value(key) < "1900") add(key, "yearUnlikely");
  const status = value("cf_etat_civil");
  if (born) {
    const age = ageOn(born, today);
    if (age > 120) add("date_of_birth", "tooOld");
    if (status === MARRIED && age < 15) add("cf_etat_civil", "tooYoungToMarry");
    const wedding = value("married_on");
    if (isDate(wedding) && ageOn(born, wedding) < 15) add("married_on", "tooYoungToMarry");
    if (isDate(value("joined_on")) && value("joined_on") < born) add("joined_on", "beforeBirth");
    const water = value("baptized_on");
    if (isDate(water) && water < born) add("baptized_on", "beforeBirth");
    else if (isDate(water) && ageOn(born, water) < 5) add("baptized_on", "baptismAge");
  }
  const children = value("cf_nb_enfants");
  const typed = Object.keys(form).filter((key) => /^child_\d+_first$/.test(key) && value(key)).length;
  if (/^\d+$/.test(children) && (Number(children) > 30 || typed > Number(children))) add("cf_nb_enfants", "childrenCount");
  if (status === MARRIED && digits(form.phone) && digits(form.phone) === digits(form.cf_tel_conjoint)) add("cf_tel_conjoint", "samePhone");
  if (full) {
    for (const key of ["other_names", "gender"]) if (form[key] !== undefined && !value(key)) add(key, "required");
    if (status === MARRIED) for (const key of ["spouse_last", "spouse_other", "spouse_first", "cf_nb_enfants"]) if (form[key] !== undefined && !value(key)) add(key, "required");
  }
  return problems;
}

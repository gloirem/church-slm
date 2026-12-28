/**
 * The full member form, with the fields of the church's earlier form (SLM App
 * 7.5). They are the church's extra fields (`custom_fields`), so a church that
 * has not defined one simply does not see it. Lists are the earlier form's.
 */
import { WORK_KEYS } from "./model";

export const MARRIED = "Marié(e)";
export const FORM_LISTS: Record<string, readonly string[]> = {
  etat_civil: ["Célibataire", MARRIED, "Divorcé(e)", "Veuf/Veuve"],
  type_mariage: ["Coutumier", "Civil", "Religieux (bénédiction nuptiale)", "Civil et religieux", "Union libre"],
  niveau_etudes: ["Aucun", "Primaire", "Secondaire", "Diplôme d'État", "Formation professionnelle", "Graduat", "Licence", "Master", "Doctorat"],
  forme_bapteme: ["Immersion", "Aspersion", "Autre forme", "Pas encore baptisé(e)"],
  affermissement: ["Oui", "Non"],
};
export const PROVINCES = [
  "Bas-Uele", "Équateur", "Haut-Katanga", "Haut-Lomami", "Haut-Uele", "Ituri", "Kasaï", "Kasaï-Central", "Kasaï-Oriental", "Kinshasa", "Kongo-Central", "Kwango", "Kwilu",
  "Lomami", "Lualaba", "Mai-Ndombe", "Maniema", "Mongala", "Nord-Kivu", "Nord-Ubangi", "Sankuru", "Sud-Kivu", "Sud-Ubangi", "Tanganyika", "Tshopo", "Tshuapa",
];
/** Two-letter codes, as the earlier form kept them. Congo first, then neighbours and the usual ones. */
export const COUNTRIES = ["CD", "CG", "AO", "BI", "RW", "UG", "TZ", "ZM", "CF", "SS", "ZA", "KE", "CM", "GA", "CI", "SN", "NG", "ZW", "MZ", "NA", "BE", "FR", "CA", "US", "GB", "CH", "CN", "IN", "LB"];

/** Where each field sits on the form; the church's other fields come last. */
export const FORM_SECTIONS = {
  place: ["quartier", "commune", "ville", "province", "pays"],
  family: ["etat_civil", "type_mariage", "tel_conjoint", "nb_enfants"],
  studies: ["qualification", "niveau_etudes"],
  faith: ["forme_bapteme", "affermissement", "eglise_provenance", "fonction"],
  notes: ["notes_75"],
} as const;
const PLACED: readonly string[] = [...Object.values(FORM_SECTIONS).flat(), ...WORK_KEYS];
export const isPlaced = (key: string) => PLACED.includes(key);

export interface FormField {
  key: string;
  label: string;
  type: string;
  options: string[];
  /** Answers already given, offered while typing. */
  answers: string[];
}

type Form = Record<string, string>;
export const fieldName = (key: string) => `cf_${key}`;

/** Checks what the database would refuse, before anything is saved. Names of fields → message keys. */
export function recordProblems(form: Form, fields: Pick<FormField, "key" | "type">[], today: string): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const { key, type } of fields) {
    const value = (form[fieldName(key)] ?? "").trim();
    if (value.length > 300) problems[fieldName(key)] = "tooLong";
    if (value && type === "number" && !/^\d{1,12}([.]\d{1,4})?$/.test(value)) problems[fieldName(key)] = "numberInvalid";
  }
  const children = (form[fieldName("nb_enfants")] ?? "").trim();
  if (children && !/^\d{1,2}$/.test(children)) problems[fieldName("nb_enfants")] = "numberInvalid";
  const dates = ["baptized_on", ...Object.keys(form).filter((name) => /^child_\d+_born$/.test(name))];
  for (const name of dates) {
    const value = (form[name] ?? "").trim();
    if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || value > today)) problems[name] = "dateInvalid";
  }
  for (const name of Object.keys(form)) {
    const row = /^child_(\d+)_first$/.exec(name)?.[1];
    if (row !== undefined && !form[name]!.trim() && [`last`, `other`, `born`].some((part) => (form[`child_${row}_${part}`] ?? "").trim())) problems[name] = "required";
  }
  return problems;
}

/**
 * The person's extra fields with this form's answers written in. A field that
 * was not on the form keeps its value; one left empty is removed.
 */
export function withFormFields(current: Record<string, unknown>, form: Form, keys: string[]): Record<string, unknown> {
  const next = { ...current };
  for (const key of keys) {
    const typed = form[fieldName(key)];
    if (typed === undefined || (WORK_KEYS as readonly string[]).includes(key)) continue;
    const value = typed.trim();
    if (value) next[key] = value;
    else delete next[key];
  }
  return next;
}

export interface ChildRow {
  first: string;
  last: string;
  other: string | null;
  gender: "male" | "female" | null;
  born: string | null;
}

/** The children written on the form. A child without a surname takes the parent's. */
export function readChildren(form: Form, parentLast: string): ChildRow[] {
  return Object.keys(form)
    .flatMap((name) => /^child_(\d+)_first$/.exec(name)?.[1] ?? [])
    .map((row) => {
      const value = (part: string) => (form[`child_${row}_${part}`] ?? "").trim().slice(0, 80);
      const gender = value("gender");
      return { first: value("first"), last: value("last") || parentLast, other: value("other") || null, gender: gender === "male" ? ("male" as const) : gender === "female" ? ("female" as const) : null, born: value("born") || null };
    })
    .filter((child) => child.first);
}

/** The name the earlier app gave a family: the husband's, in the order nom, postnom, prénom. */
export function familyName(husband: { last: string; other: string | null; first: string }): string {
  return `Famille ${[husband.last, husband.other, husband.first].filter(Boolean).join(" ")}`.slice(0, 120);
}
export const sameName = (a: string | null | undefined, b: string | null | undefined) => {
  const plain = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  return plain(a) !== "" && plain(a) === plain(b);
};

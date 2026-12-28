/**
 * Everybody on file at once: extractions with "and / or" conditions, statistics
 * and missing families. Same criteria, same rules and same answers as the
 * "Base de données" section of the church's own file. No I/O here.
 */
import { ageOn } from "./age";
import { FORM_LISTS, MARRIED } from "./record-fields";
import { WORK_SITUATIONS } from "./model";

/** One line of the database function `people_sheet`. */
export interface Person {
  id: string;
  member: string | null;
  number: string | null;
  state: string;
  last: string;
  other: string | null;
  first: string;
  gender: "male" | "female" | null;
  born: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  branch: string;
  branchId: string;
  joined: string | null;
  married: string | null;
  baptized: string | null;
  household: string | null;
  family: string | null;
  familyRole: string | null;
  fields: Record<string, unknown>;
  spouse: string | null;
  spouseId: string | null;
  children: number;
  childNames: string[];
  departments: { id: string; name: string; duty: string; role: string }[];
  photo: boolean;
  card: string | null;
  missing: string[];
}

export const fullName = (person: Pick<Person, "last" | "other" | "first">) => [person.last, person.other, person.first].filter(Boolean).join(" ");
const field = (person: Person, key: string) => (typeof person.fields[key] === "string" || typeof person.fields[key] === "number" ? String(person.fields[key]).trim() : "");
const year = (date: string | null) => (date ? Number(date.slice(0, 4)) : null);
const month = (date: string | null) => (date ? String(Number(date.slice(5, 7))) : "");
const whole = (value: string) => (/^\d+$/.test(value) ? Number(value) : null);
/** Without accents or capitals. */
export const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Age groups, with their first and last age. */
export const BANDS = [["child", 0, 12], ["teen", 13, 15], ["young", 16, 29], ["adult", 30, 59], ["senior", 60, 200]] as const;
export const bandOf = (age: number | null) => (age === null ? "unknown" : (BANDS.find(([, from, to]) => age >= from && age <= to)?.[0] ?? "unknown"));
const aged = (person: Person, today: string) => (person.born ? ageOn(person.born, today) : null);

/** Days until the next birthday. A 29 February falls on 1 March in other years. */
export function daysToBirthday(born: string | null, today: string): number | null {
  if (!born) return null;
  const start = Date.parse(`${today}T00:00:00Z`);
  const at = (y: number) => Date.UTC(y, Number(born.slice(5, 7)) - 1, Number(born.slice(8, 10)));
  const now = Number(today.slice(0, 4));
  return Math.round(((at(now) < start ? at(now + 1) : at(now)) - start) / 86_400_000);
}

type Kind = "enum" | "multi" | "number" | "text";
type Value = string | number | null | string[];
interface Criterion {
  kind: Kind;
  get: (person: Person, today: string) => Value;
  /** For a list: the answers that always exist. Others are read from the records. */
  options?: readonly string[];
}
const enumOf = (get: Criterion["get"], options?: readonly string[]): Criterion => ({ kind: "enum", get, options });
const textOf = (key: string): Criterion => ({ kind: "text", get: (person) => field(person, key) });
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1));

export const CRITERIA = {
  last: { kind: "text", get: (p) => p.last },
  other: { kind: "text", get: (p) => p.other ?? "" },
  first: { kind: "text", get: (p) => p.first },
  gender: enumOf((p) => p.gender ?? "", ["male", "female"]),
  age: { kind: "number", get: aged },
  band: enumOf((p, today) => bandOf(aged(p, today)), [...BANDS.map(([key]) => key), "unknown"]),
  birthYear: { kind: "number", get: (p) => year(p.born) },
  birthMonth: enumOf((p) => month(p.born), MONTHS),
  birthdayIn: { kind: "number", get: (p, today) => daysToBirthday(p.born, today) },
  number: { kind: "text", get: (p) => p.number ?? "" },
  pays: enumOf((p) => field(p, "pays")),
  province: textOf("province"),
  ville: textOf("ville"),
  commune: textOf("commune"),
  quartier: textOf("quartier"),
  address: { kind: "text", get: (p) => p.address ?? "" },
  phone: { kind: "text", get: (p) => p.phone ?? "" },
  email: { kind: "text", get: (p) => p.email ?? "" },
  etat_civil: enumOf((p) => field(p, "etat_civil"), FORM_LISTS.etat_civil),
  type_mariage: enumOf((p) => field(p, "type_mariage"), FORM_LISTS.type_mariage),
  spouse: { kind: "text", get: (p) => p.spouse ?? "" },
  marriageYear: { kind: "number", get: (p) => year(p.married) },
  nb_enfants: { kind: "number", get: (p) => whole(field(p, "nb_enfants")) },
  childrenOnFile: { kind: "number", get: (p) => p.children },
  family: { kind: "text", get: (p) => p.family ?? "" },
  state: enumOf((p) => p.state, ["active", "inactive", "candidate", "visitor", "moved", "deceased"]),
  branch: enumOf((p) => p.branch),
  joinYear: { kind: "number", get: (p) => year(p.joined) },
  joinMonth: enumOf((p) => month(p.joined), MONTHS),
  forme_bapteme: enumOf((p) => field(p, "forme_bapteme"), FORM_LISTS.forme_bapteme),
  baptismYear: { kind: "number", get: (p) => year(p.baptized) },
  affermissement: enumOf((p) => field(p, "affermissement"), FORM_LISTS.affermissement),
  eglise_provenance: textOf("eglise_provenance"),
  fonction: textOf("fonction"),
  department: { kind: "multi", get: (p) => p.departments.map((row) => row.name) },
  departmentDuty: { kind: "text", get: (p) => p.departments.map((row) => row.duty).filter(Boolean).join(", ") },
  departmentCount: { kind: "number", get: (p) => p.departments.length },
  situation_pro: enumOf((p) => field(p, "situation_pro"), WORK_SITUATIONS),
  profession: textOf("profession"),
  activite: textOf("activite"),
  qualification: textOf("qualification"),
  niveau_etudes: enumOf((p) => field(p, "niveau_etudes"), FORM_LISTS.niveau_etudes),
  complete: enumOf((p) => (p.missing.length ? "no" : "yes"), ["yes", "no"]),
  card: enumOf((p) => (p.photo ? "ready" : "noPhoto"), ["ready", "noPhoto"]),
  notes: textOf("notes_75"),
} satisfies Record<string, Criterion>;
export type CriterionKey = keyof typeof CRITERIA;
const isCriterion = (key: unknown): key is CriterionKey => typeof key === "string" && Object.hasOwn(CRITERIA, key);
export const kindOf = (key: CriterionKey): Kind => CRITERIA[key].kind;

/** The list of criteria, by subject. */
export const CRITERIA_GROUPS: [string, CriterionKey[]][] = [
  ["identity", ["last", "other", "first", "gender", "age", "band", "birthYear", "birthMonth", "birthdayIn", "number"]],
  ["contact", ["pays", "province", "ville", "commune", "quartier", "address", "phone", "email"]],
  ["family", ["etat_civil", "type_mariage", "spouse", "marriageYear", "nb_enfants", "childrenOnFile", "family"]],
  ["church", ["state", "branch", "joinYear", "joinMonth", "forme_bapteme", "baptismYear", "affermissement", "eglise_provenance", "fonction", "department", "departmentDuty", "departmentCount"]],
  ["work", ["situation_pro", "profession", "activite", "qualification", "niveau_etudes"]],
  ["follow", ["complete", "card", "notes"]],
];

export const OPERATORS = {
  enum: ["is", "not", "empty", "filled"],
  multi: ["has", "lacks", "empty", "filled"],
  number: ["min", "max", "eq", "between", "empty", "filled"],
  text: ["contains", "exact", "empty", "filled"],
} as const satisfies Record<Kind, readonly string[]>;
export type Operator = (typeof OPERATORS)[Kind][number];

export interface Condition {
  f: CriterionKey;
  op: Operator;
  v?: string;
  /** The second number of "between". */
  w?: string;
}
/** Every condition of `base`, and at least one of the cases, each case being true in full. */
export interface PeopleQuery {
  base: Condition[];
  groups: Condition[][];
}
export const EMPTY_QUERY: PeopleQuery = { base: [], groups: [] };
export const takesNoValue = (op: Operator) => op === "empty" || op === "filled";

/** Reads a query from the address or from a saved filter; whatever is not understood is left out. */
export function readQuery(input: unknown): PeopleQuery {
  let raw = input;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return EMPTY_QUERY;
    }
  }
  if (!raw || typeof raw !== "object") return EMPTY_QUERY;
  const list = (value: unknown): Condition[] =>
    (Array.isArray(value) ? value : []).slice(0, 30).flatMap((item) => {
      const row = (item ?? {}) as Record<string, unknown>;
      if (!isCriterion(row.f) || !(OPERATORS[kindOf(row.f)] as readonly unknown[]).includes(row.op)) return [];
      const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).slice(0, 120) : undefined);
      const condition: Condition = { f: row.f, op: row.op as Operator };
      if (!takesNoValue(condition.op)) {
        condition.v = text(row.v) ?? "";
        if (condition.op === "between") condition.w = text(row.w) ?? "";
      }
      return [condition];
    });
  const { base, groups } = raw as { base?: unknown; groups?: unknown };
  return { base: list(base), groups: (Array.isArray(groups) ? groups : []).slice(0, 20).map(list).filter((group) => group.length > 0) };
}
export const isEmptyQuery = (query: PeopleQuery) => query.base.length === 0 && query.groups.length === 0;
export const sameQuery = (a: PeopleQuery, b: PeopleQuery) => JSON.stringify(a) === JSON.stringify(b);

/** The address of an extraction. */
export const extractionHref = (query: PeopleQuery, more = "") => `/app/members/extractions?q=${encodeURIComponent(JSON.stringify(query))}${more}`;

/** True, false, or null when the record does not say (an unknown age, for instance). */
type Answer = boolean | null;
const all = (answers: Answer[]): Answer => (answers.includes(false) ? false : answers.includes(null) ? null : true);
const any = (answers: Answer[]): Answer => (answers.includes(true) ? true : answers.includes(null) ? null : false);
const valueOf = (key: CriterionKey, person: Person, today: string): Value => (CRITERIA[key] as Criterion).get(person, today);

export function meets(person: Person, condition: Condition, today: string): Answer {
  const value = valueOf(condition.f, person, today);
  const nothing = Array.isArray(value) ? value.length === 0 : value === null || value === "";
  if (condition.op === "empty") return nothing;
  if (condition.op === "filled") return !nothing;
  const wanted = condition.v ?? "";
  if (typeof value === "number" || (value === null && kindOf(condition.f) === "number")) {
    if (value === null) return null;
    const a = Number(wanted);
    const b = Number(condition.w ?? "");
    if (condition.op === "min") return value >= a;
    if (condition.op === "max") return value <= a;
    if (condition.op === "between") return value >= Math.min(a, b) && value <= Math.max(a, b);
    return value === a;
  }
  if (Array.isArray(value)) return condition.op === "has" ? value.includes(wanted) : !value.includes(wanted);
  const text = value ?? "";
  if (condition.op === "contains") return fold(text).includes(fold(wanted));
  if (condition.op === "exact") return fold(text) === fold(wanted);
  return condition.op === "not" ? text !== wanted : text === wanted;
}

export function matches(person: Person, query: PeopleQuery, today: string): Answer {
  const base = all(query.base.map((condition) => meets(person, condition, today)));
  if (base === false) return false;
  return all([base, query.groups.length > 0 ? any(query.groups.map((group) => all(group.map((condition) => meets(person, condition, today))))) : true]);
}

/** The people found, and those whose record does not say enough to decide. */
export function extract(people: Person[], query: PeopleQuery, today: string) {
  const found: Person[] = [];
  const unsure: Person[] = [];
  for (const person of people) {
    const answer = matches(person, query, today);
    if (answer === true) found.push(person);
    else if (answer === null) unsure.push(person);
  }
  return { found, unsure };
}

const adults = (gender: string): PeopleQuery => ({
  base: [{ f: "gender", op: "is", v: gender }],
  groups: [[{ f: "etat_civil", op: "is", v: MARRIED }], [{ f: "etat_civil", op: "is", v: "Célibataire" }, { f: "age", op: "min", v: "30" }]],
});
/** The eight extractions ready to use. */
export const PRESETS: { key: string; query: (today: string) => PeopleQuery }[] = [
  { key: "men", query: () => adults("male") },
  { key: "women", query: () => adults("female") },
  { key: "youth", query: () => ({ base: [{ f: "age", op: "between", v: "16", w: "29" }], groups: [] }) },
  { key: "sunday", query: () => ({ base: [{ f: "age", op: "max", v: "15" }], groups: [] }) },
  { key: "couples", query: () => ({ base: [{ f: "etat_civil", op: "is", v: MARRIED }], groups: [] }) },
  { key: "unbaptized", query: () => ({ base: [{ f: "forme_bapteme", op: "is", v: "Pas encore baptisé(e)" }], groups: [] }) },
  { key: "birthdays", query: (today) => ({ base: [{ f: "birthMonth", op: "is", v: String(Number(today.slice(5, 7))) }], groups: [] }) },
  { key: "incomplete", query: () => ({ base: [{ f: "complete", op: "is", v: "no" }], groups: [] }) },
];

/** What a criterion offers to choose from. */
export function optionsOf(key: CriterionKey, people: Person[], today: string): string[] {
  const { options, kind } = CRITERIA[key] as Criterion;
  if (kind === "number" || kind === "text") return [];
  if (options && key !== "state") return [...options];
  const present = [...new Set(people.flatMap((person) => valueOf(key, person, today) as string | string[]))].filter(Boolean);
  return key === "state" ? (options ?? []).filter((state) => state !== "candidate" || present.includes(state)) : present.sort((a, b) => a.localeCompare(b, "fr"));
}

// Quick filters ---------------------------------------------------------------

export const FACETS = ["qualification", "profession", "niveau_etudes", "department", "departmentDuty", "fonction", "quartier", "ville", "branch", "state", "etat_civil", "band", "forme_bapteme", "gender"] as const satisfies readonly CriterionKey[];
export type Facet = (typeof FACETS)[number];

/** The answers present for one criterion with how many people gave each, among the people the other criteria keep. */
export function facet(people: Person[], query: PeopleQuery, key: CriterionKey, today: string): { values: { value: string; count: number }[]; none: number } {
  const others: PeopleQuery = { base: query.base.filter((condition) => condition.f !== key), groups: query.groups };
  const counts = new Map<string, { value: string; count: number }>();
  let none = 0;
  for (const person of people) {
    if (matches(person, others, today) !== true) continue;
    const value = valueOf(key, person, today);
    const list = (Array.isArray(value) ? value : key === "departmentDuty" ? String(value ?? "").split(/,\s*/) : [String(value ?? "")]).filter((item) => item !== "" && item !== "unknown");
    if (list.length === 0) none += 1;
    for (const plain of new Set(list.map(fold))) {
      const known = counts.get(plain) ?? { value: list.find((item) => fold(item) === plain)!, count: 0 };
      counts.set(plain, { ...known, count: known.count + 1 });
    }
  }
  return { values: [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "fr")), none };
}

const chipOperator = (key: CriterionKey): Operator => (kindOf(key) === "multi" ? "has" : kindOf(key) === "text" ? "exact" : "is");
const isChip = (condition: Condition, key: CriterionKey, value: string | null) =>
  condition.f === key && (value === null ? condition.op === "empty" : condition.op === chipOperator(key) && fold(condition.v ?? "") === fold(value));
/** Whether a quick filter is in use, alone or as one of the alternatives. */
export const isChosen = (query: PeopleQuery, key: CriterionKey, value: string | null) =>
  [...query.base, ...query.groups.filter((group) => group.length === 1).map((group) => group[0]!)].some((condition) => isChip(condition, key, value));

/** Adds a quick filter, or takes it back. Two answers for the same criterion mean one or the other. */
export function toggle(query: PeopleQuery, key: CriterionKey, value: string | null): PeopleQuery {
  const alone = (group: Condition[]) => group.length === 1 && group[0]!.f === key;
  if (query.base.some((condition) => isChip(condition, key, value))) return { ...query, base: query.base.filter((condition) => !isChip(condition, key, value)) };
  if (query.groups.some((group) => alone(group) && isChip(group[0]!, key, value))) {
    const groups = query.groups.filter((group) => !(alone(group) && isChip(group[0]!, key, value)));
    const left = groups.filter(alone);
    // A single alternative is no longer one: it becomes a plain criterion.
    return left.length === 1 && groups.length === 1 ? { base: [...query.base, left[0]![0]!], groups: [] } : { ...query, groups };
  }
  const added: Condition = value === null ? { f: key, op: "empty" } : { f: key, op: chipOperator(key), v: value };
  const held = query.base.find((condition) => condition.f === key && (condition.op === added.op || condition.op === "empty"));
  if (held && query.groups.length === 0) return { base: query.base.filter((condition) => condition !== held), groups: [[held], [added]] };
  if (query.groups.length > 0 && query.groups.every(alone)) return { ...query, groups: [...query.groups, [added]] };
  return { ...query, base: [...query.base, added] };
}

// Statistics --------------------------------------------------------------------

export interface Tally {
  value: string;
  count: number;
}
export const STATISTICS = ["state", "gender", "band", "etat_civil", "department", "ville", "forme_bapteme", "joinYear"] as const;
export type Statistic = (typeof STATISTICS)[number];

/** People counted in each figure: not those who moved away or died. An empty `value` means the record does not say. */
export function statistics(people: Person[], today: string): { total: number; tallies: Record<Statistic, Tally[]> } {
  const counted = people.filter((person) => person.state !== "moved" && person.state !== "deceased");
  const tally = (key: Statistic): Tally[] => {
    const counts = new Map<string, number>();
    for (const person of counted) {
      const value = valueOf(key, person, today);
      const list = Array.isArray(value) ? (value.length ? value : [""]) : [value === null ? "" : String(value)];
      for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    const rows = [...counts].map(([value, count]) => ({ value, count }));
    if (key === "band") return rows.sort((a, b) => place(a.value) - place(b.value));
    // By year, the unknown ones last.
    if (key === "joinYear") return rows.sort((a, b) => (a.value || "9999").localeCompare(b.value || "9999"));
    return rows.sort((a, b) => b.count - a.count);
  };
  const place = (band: string) => (band === "unknown" ? 99 : BANDS.findIndex(([key]) => key === band));
  return { total: counted.length, tallies: Object.fromEntries(STATISTICS.map((key) => [key, tally(key)])) as Record<Statistic, Tally[]> };
}

// Families ----------------------------------------------------------------------

export const FAMILY_STATUSES: readonly string[] = [MARRIED, "Divorcé(e)", "Veuf/Veuve"];
const words = (value: string) => fold(value).replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);

/** Whether a name written on somebody's record is this person: same surname and first name, and the same post-nom when both give one. */
function isNamed(person: Person, name: string): boolean {
  const written = words(name);
  const main = [...words(person.last), ...words(person.first)];
  if (written.length < 2 || !main.every((word) => written.includes(word))) return false;
  const rest = written.filter((word) => !main.includes(word));
  const other = words(person.other ?? "");
  return rest.length === 0 || other.length === 0 || rest.every((word) => other.includes(word));
}

/** The same surname and post-nom: a first name spelled in two ways (Reagan, Reagen) is still the same husband. */
function isNearlyNamed(person: Person, name: string): boolean {
  const written = words(name);
  const other = words(person.other ?? "");
  const main = [...words(person.last), ...other];
  return other.length > 0 && written.length >= main.length && main.every((word) => written.includes(word));
}

export interface FamilyPlan {
  /** An existing family to join; otherwise one is created with this name. */
  household: string | null;
  name: string;
  branch: string;
  people: { id: string; role: "head" | "spouse"; label: string }[];
}

/**
 * The families still to create: every married, widowed or divorced person has
 * one, named after the husband. A wife joins her husband's; without him on file
 * the family bears the name written on her record, or her own.
 */
export function missingFamilies(people: Person[]): FamilyPlan[] {
  const living = people.filter((person) => person.state !== "deceased");
  const placed = new Map<string, FamilyPlan>();
  const plans: FamilyPlan[] = [];
  const known = new Map(people.filter((person) => person.household).map((person) => [fold(person.family ?? ""), person]));
  const open = (person: Person, name: string): FamilyPlan => {
    const same = plans.find((plan) => fold(plan.name) === fold(name));
    if (same) return same;
    const existing = known.get(fold(name));
    const plan: FamilyPlan = { household: existing?.household ?? null, name: existing?.family ?? name, branch: person.branchId, people: [] };
    plans.push(plan);
    return plan;
  };
  const join = (person: Person, plan: FamilyPlan, role: "head" | "spouse") => {
    plan.people.push({ id: person.id, role, label: fullName(person) });
    placed.set(person.id, plan);
  };
  const into = (person: Person): FamilyPlan => {
    const plan = placed.get(person.id) ?? plans.find((row) => row.household === person.household);
    if (plan) return plan;
    const made: FamilyPlan = { household: person.household, name: person.family ?? "", branch: person.branchId, people: [] };
    plans.push(made);
    return made;
  };
  const labelOf = (person: Person) => `Famille ${[person.last.toLocaleUpperCase("fr"), person.other, person.first].filter(Boolean).join(" ")}`;
  // Read on either record: whoever of the two names the other.
  const partner = (person: Person, among: Person[]) =>
    onRecord(person, among) ?? among.find((other) => other.spouse && (isNamed(person, other.spouse) || isNearlyNamed(person, other.spouse)));
  const onRecord = (person: Person, among: Person[]) =>
    among.find((other) => other.id === person.spouseId || other.spouseId === person.id) ?? (person.spouse ? (among.find((other) => isNamed(other, person.spouse!)) ?? among.find((other) => isNearlyNamed(other, person.spouse!))) : undefined);
  const needs = (person: Person) => !person.household && FAMILY_STATUSES.includes(field(person, "etat_civil"));
  const men = living.filter((person) => person.gender === "male");
  const women = living.filter((person) => person.gender !== "male");
  for (const man of men.filter(needs)) {
    const wife = partner(man, women.filter((woman) => woman.household && field(woman, "etat_civil") === MARRIED));
    join(man, wife ? into(wife) : open(man, labelOf(man)), "head");
  }
  for (const woman of women.filter(needs)) {
    const husband = partner(woman, men);
    const family = husband && (husband.household || placed.has(husband.id)) ? into(husband) : null;
    if (family) join(woman, family, "spouse");
    else join(woman, open(woman, woman.spouse ? `Famille ${woman.spouse}` : labelOf(woman)), woman.spouse ? "spouse" : "head");
  }
  return plans.filter((plan) => plan.people.length > 0);
}

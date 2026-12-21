/**
 * The pastoral interview sheet of SLM App v7.5 ("Fiche d'entretien pastoral").
 * Keys are 7.5's own, so sheets brought across from 7.5 open unchanged; the
 * checkbox values are 7.5's French wording, stored as written.
 */

/** Free-text boxes, in the order of the sheet, with the section each one opens. */
export const SHEET_BOXES = [
  { key: "demande", section: 2 },
  { key: "deroulement", section: 3 },
  { key: "discernement", section: null },
  { key: "ecritures", section: 4 },
  { key: "priere", section: null },
  { key: "conseils", section: 5 },
  { key: "engagements", section: null },
] as const;

export type SheetBoxKey = (typeof SHEET_BOXES)[number]["key"];

export const ORIENTATIONS = ["Aucune", "Autre pasteur / responsable", "Département ou ministère", "Professionnel (santé, juridique…)"] as const;
export const NEXT_STEPS = ["Nouveau rendez-vous", "Visite à domicile", "Appel téléphonique", "Clôturé"] as const;

export interface Sheet {
  lieu?: string;
  demande?: string;
  deroulement?: string;
  discernement?: string;
  ecritures?: string;
  priere?: string;
  conseils?: string;
  engagements?: string;
  points?: string;
  orientation?: string[];
  suite?: string[];
}

const TEXT_KEYS = ["lieu", ...SHEET_BOXES.map((box) => box.key), "points"] as const;
const MAX_BOX = 4000;

/** Reads a sheet from a form: known keys only, trimmed, checkbox values from the fixed lists. */
export function sheetFromForm(form: FormData): Sheet {
  const sheet: Sheet = {};
  for (const key of TEXT_KEYS) {
    const value = String(form.get(`sheet_${key}`) ?? "").trim().slice(0, key === "lieu" ? 200 : MAX_BOX);
    if (value) sheet[key] = value;
  }
  const orientation = form.getAll("sheet_orientation").map(String).filter((value) => (ORIENTATIONS as readonly string[]).includes(value));
  const suite = form.getAll("sheet_suite").map(String).filter((value) => (NEXT_STEPS as readonly string[]).includes(value));
  if (orientation.length) sheet.orientation = orientation;
  if (suite.length) sheet.suite = suite;
  return sheet;
}

/** A sheet as stored (possibly from 7.5): only what the screen knows how to show. */
export function readSheet(value: unknown): Sheet {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const sheet: Sheet = {};
  for (const key of TEXT_KEYS) if (typeof raw[key] === "string" && raw[key]) sheet[key] = raw[key] as string;
  for (const key of ["orientation", "suite"] as const) if (Array.isArray(raw[key])) sheet[key] = (raw[key] as unknown[]).filter((item): item is string => typeof item === "string");
  return sheet;
}

/** How many interviews this person had before this one (same person, or same name when outside the church). */
export function interviewNumber<T extends { id: string; person_id: string | null; external_name: string | null; interview_on: string; interview_time: string | null; created_at: string }>(
  current: T,
  all: T[],
): { number: number; previous: T | null } {
  const same = (other: T) =>
    other.id !== current.id &&
    (current.person_id ? other.person_id === current.person_id : !other.person_id && (other.external_name ?? "").trim().toLowerCase() === (current.external_name ?? "").trim().toLowerCase());
  const key = (row: T) => `${row.interview_on}|${row.interview_time ?? ""}|${row.created_at}`;
  const before = all.filter((other) => same(other) && key(other) < key(current)).sort((a, b) => key(b).localeCompare(key(a)));
  return { number: before.length + 1, previous: before[0] ?? null };
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** 7.5's date: "2 nov. 2026". */
export function fdate(value: string | null | undefined): string {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month ? `${Number(day)} ${MOIS[Number(month) - 1]} ${year}` : value;
}

/** 7.5's name order on the sheet: first name, name, post-name. */
export const sheetName = (person: { first_name: string; last_name: string; other_names: string | null } | null, external: string | null) =>
  person ? [person.first_name, person.last_name, person.other_names].filter(Boolean).join(" ") : (external ?? "");
